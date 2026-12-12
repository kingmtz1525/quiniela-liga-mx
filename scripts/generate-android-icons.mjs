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
const BG = { r: 13, g: 19, b: 28, alpha: 1 }; // #0D131C, fondo HUD de la app

// Densidades Android: factor respecto a mdpi.
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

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
    // Legacy: escudo casi completo con un pequeño margen sobre el fondo
    // HUD, para que el anillo verde no se corte (Cesar, 2026-12-12).
    const legacyShield = Math.round(launcherSize * 0.94);
    const legacyBg = await sharp({
      create: { width: launcherSize, height: launcherSize, channels: 4, background: BG },
    })
      .png()
      .toBuffer();
    const legacyLogo = await sharp(icon).resize(legacyShield, legacyShield).png().toBuffer();
    await sharp(legacyBg)
      .composite([
        {
          input: legacyLogo,
          left: Math.round((launcherSize - legacyShield) / 2),
          top: Math.round((launcherSize - legacyShield) / 2),
        },
      ])
      .png()
      .toFile(path.join(dir, 'ic_launcher.png'));
    // Round: escudo completo con esquinas transparentes.
    const roundShield = Math.round(launcherSize * 0.98);
    const roundCanvas = await sharp({
      create: { width: launcherSize, height: launcherSize, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .png()
      .toBuffer();
    const roundLogo = await sharp(icon).resize(roundShield, roundShield).png().toBuffer();
    await sharp(roundCanvas)
      .composite([
        {
          input: roundLogo,
          left: Math.round((launcherSize - roundShield) / 2),
          top: Math.round((launcherSize - roundShield) / 2),
        },
      ])
      .png()
      .toFile(path.join(dir, 'ic_launcher_round.png'));
    // Adaptativo: el escudo COMPLETO dentro de la zona segura (~70% del
    // lienzo de 108dp, centrado, fondo transparente) para que ninguna
    // máscara del cajón de aplicaciones (círculo, squircle) lo recorte.
    const foregroundSize = 108 * factor;
    const fgShield = Math.round(foregroundSize * 0.7);
    const fgCanvas = await sharp({
      create: { width: foregroundSize, height: foregroundSize, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .png()
      .toBuffer();
    const fgLogo = await sharp(icon).resize(fgShield, fgShield).png().toBuffer();
    await sharp(fgCanvas)
      .composite([
        {
          input: fgLogo,
          left: Math.round((foregroundSize - fgShield) / 2),
          top: Math.round((foregroundSize - fgShield) / 2),
        },
      ])
      .png()
      .toFile(path.join(dir, 'ic_launcher_foreground.png'));
    console.log(`mipmap-${density}: launcher ${launcherSize}px, foreground ${foregroundSize}px`);
  }

  // Fondo del icono adaptable: HUD oscuro en vez del blanco por defecto.
  const valuesDir = path.join(RES, 'values');
  await mkdir(valuesDir, { recursive: true });
  await writeFile(
    path.join(valuesDir, 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0D131C</color>\n</resources>\n`,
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
