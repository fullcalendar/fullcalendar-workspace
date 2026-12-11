import { resolve } from 'node:path'
export default { root: import.meta.dirname, base: './', logLevel: 'warn', build: { target: 'es2022', outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 99999, rollupOptions: { input: { sx: resolve(import.meta.dirname, 'sx.html'), bry: resolve(import.meta.dirname, 'bry.html') } } }, server: { fs: { allow: ['/'] } } }
