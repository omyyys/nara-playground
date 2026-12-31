import { existsSync, readdirSync } from 'node:fs'
import { defineConfig } from 'vite'

const publicDir = 'public/nara'
if (['nara.wasm', 'compiler.wasm', 'narai.wasm', 'std/stdio.nara'].some(path => !existsSync(publicDir + '/' + path))) {
  throw new Error('Missing Nara assets. Run ./build-wasm.sh before starting Vite.')
}

const library = readdirSync(publicDir + '/std', { recursive: true, encoding: 'utf8' })
  .filter(path => path.endsWith('.nara'))

export default defineConfig({
  base: '/nara-playground/',
  publicDir,
  worker: { format: 'es' },
  define: { __STDLIB__: JSON.stringify(library) },
})
