import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Strict Content-Security-Policy for the packaged app. The dev server is left
// unblocked so React Fast Refresh keeps working.
function cspOnBuild() {
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob: mediastream:",
    "connect-src 'self' blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; ')
  return {
    name: 'punchreel-csp-on-build',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('</head>', `    <meta http-equiv="Content-Security-Policy" content="${csp}" />\n  </head>`)
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), cspOnBuild()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: { port: 5199, strictPort: true },
})
