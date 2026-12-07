// Genera los iconos de launcher y las pantallas de splash de Android a partir
// de resources/icon.png (el logo de la quiniela, pwa-512.png del sitio en vivo).
// Uso: node scripts/generate-android-icons.mjs (se corre en CI después de
// `npx cap add android` y `npx cap sync android`).
// Solo depende de `sharp` (devDependency).
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const ICON_SRC = path.join(ROOT, 'resources', 'icon.png');
const RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
const BG = { r: 10, g: 14, b: 23, alpha: 1 }; // #0A0E17, fondo obsidiana de la app

// Densidades Android: factor respecto a mdpi.
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

const circleSvg = (size) =>
  Buffer.from(
    `<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></svg>`,
  );

async function main() {
  if (!existsSync(ICON_SRC)) {
    throw new Error(`No existe ${ICON_SRC}. Descarga primero el icono del sitio en vivo.`);
  }
  if (!existsSync(RES)) {
    throw new Error(`No existe ${RES}. Corre primero 'npx cap add android'.`);
  }
  const icon = await readFile(ICON_SRC);

  // Iconos de launcher por densidad.
  for (const [density, factor] of Object.entries(DENSITIES)) {
    const dir = path.join(RES, `mipmap-${density}`);
    await mkdir(dir, { recursive: true });
    const launcherSize = 48 * factor;
    await sharp(icon).resize(launcherSize, launcherSize).png().toFile(path.join(dir, 'ic_launcher.png'));
    await sharp(icon)
      .resize(launcherSize, launcherSize)
      .composite([{ input: circleSvg(launcherSize), blend: 'dest-in' }])
      .png()
      .toFile(path.join(dir, 'ic_launcher_round.png'));
    const foregroundSize = 108 * factor;
    await sharp(icon).resize(foregroundSize, foregroundSize).png().toFile(path.join(dir, 'ic_launcher_foreground.png'));
    console.log(`mipmap-${density}: launcher ${launcherSize}px, foreground ${foregroundSize}px`);
  }

  // Fondo del icono adaptable: obsidiana en vez del blanco por defecto.
  const valuesDir = path.join(RES, 'values');
  await mkdir(valuesDir, { recursive: true });
  await writeFile(
    path.join(valuesDir, 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0A0E17</color>\n</resources>\n`,
  );

  // Splash: reescribe cada splash.png que generó `cap add android` con el
  // fondo obsidiana y el logo centrado, respetando sus medidas originales.
  const entries = await readdir(RES, { withFileTypes: true });
  const splashDirs = entries
    .filter((e) => e.isDirectory() && e.name.startsWith('drawable'))
    .map((e) => path.join(RES, e.name));
  let splashCount = 0;
  for (const dir of splashDirs) {
    const splashPath = path.join(dir, 'splash.png');
    if (!existsSync(splashPath)) continue;
    const { width, height } = await sharp(splashPath).metadata();
    const iconSize = Math.round(Math.min(width, height) * 0.55);
    const bg = await sharp({ create: { width, height, channels: 4, background: BG } })
      .png()
      .toBuffer();
    const logo = await sharp(icon).resize(iconSize, iconSize).png().toBuffer();
    await sharp(bg)
      .composite([{ input: logo, left: Math.round((width - iconSize) / 2), top: Math.round((height - iconSize) / 2) }])
      .png()
      .toFile(splashPath);
    splashCount++;
    console.log(`${path.relative(RES, splashPath)}: ${width}x${height}, logo ${iconSize}px`);
  }
  console.log(`Iconos y splash listos (${splashCount} splash reescritos).`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
