import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { createChordFlaskMiddleware } from './server/chordflaskBridge.ts'
import { createLeadsheetMiddleware } from './server/leadsheetBridge.ts'
import { createLibraryMiddleware } from './server/libraryBridge.ts'

// https://vite.dev/config/
export default defineConfig({
  // The public site sits at the root of motiflab.sudox.top (set in deploy.yml); local use keeps /motiflab/, which saved library links rely on.
  base: process.env.MOTIFLAB_BASE ?? '/motiflab/',
  plugins: [react(), {
    name: 'motiflab-local-chordflask',
    configureServer(server) { server.middlewares.use(createChordFlaskMiddleware()) },
    configurePreviewServer(server) { server.middlewares.use(createChordFlaskMiddleware()) },
  }, {
    name: 'motiflab-local-leadsheet',
    configureServer(server) { server.middlewares.use(createLeadsheetMiddleware()) },
    configurePreviewServer(server) { server.middlewares.use(createLeadsheetMiddleware()) },
  }, {
    name: 'motiflab-local-library',
    configureServer(server) { server.middlewares.use(createLibraryMiddleware()) },
    configurePreviewServer(server) { server.middlewares.use(createLibraryMiddleware()) },
  }],
})
