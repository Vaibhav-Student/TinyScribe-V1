import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const META_CSP = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "media-src 'self' blob:",
  "connect-src 'self' https://raw.githubusercontent.com",
  "base-uri 'self'",
  "form-action 'none'"
].join('; ')

const BASE_SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Resource-Policy': 'same-origin'
}

const injectBuildCsp = {
  name: 'inject-build-csp',
  apply: 'build',
  transformIndexHtml() {
    return [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: META_CSP },
        injectTo: 'head-prepend'
      }
    ]
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), injectBuildCsp],
  server: {
    headers: BASE_SECURITY_HEADERS
  },
  preview: {
    headers: {
      ...BASE_SECURITY_HEADERS,
      'Content-Security-Policy': `${META_CSP}; frame-ancestors 'none'`
    }
  }
})
