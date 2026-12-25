import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['logo-quinielas-mx.png'],
      manifest: {
        name: 'Quinielas MX',
        short_name: 'Quinielas MX',
        description: 'Quinielas de fútbol para el grupo de amigos: 1 punto por acertar quién gana',
        lang: 'es',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#0A0E17',
        theme_color: '#0A0E17',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Solo se guarda en caché la aplicación (archivos estáticos). Nunca datos de Supabase.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [],
        // Aviso al jugador cuando Cesar confirma su pago (Web Push).
        importScripts: ['push-sw.js'],
      },
    }),
  ],
})
