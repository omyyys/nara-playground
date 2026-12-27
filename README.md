# sbpl-playground

A browser playground for [SBPL](https://github.com/omyyys/sbplsbpl). Try it at <https://omyyys.github.io/sbpl-playground/>.

Programs run entirely in the browser, in a Web Worker, in one of two modes:

- **Interpreter** runs the source directly with `sbpl.wasm`.
- **Compiler** turns the source into WebAssembly text with `compiler.wasm`, assembles it with wabt, and runs the result.

Compilation and execution are each limited to 5 seconds, and output to 1 MiB.

## Develop

Building requires Linux x86-64, Node.js (CI uses 24), GNU Make 4.3+, NASM, binutils, and wabt.

```sh
git clone --recurse-submodules https://github.com/omyyys/sbpl-playground.git
cd sbpl-playground
npm ci
./build-wasm.sh   # required before starting Vite
npm run dev
```

To run the browser tests, first install Chromium with `npx playwright install chromium`, then use `npm test`.

## Compiler updates

The language, compiler, and standard library live in the `sbplsbpl/` submodule. Make changes to them upstream, then run `npm run update:sbplsbpl` to fetch the latest version, rebuild the WebAssembly, and stage the new pin.

Pushes to `main` deploy to GitHub Pages once CI passes.
