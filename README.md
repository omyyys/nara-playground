# nara-playground

A browser playground for [Nara](https://github.com/omyyys/nara). Try it at <https://omyyys.github.io/nara-playground/>.

All three modes run entirely in your browser in a Web Worker.

- **Compiler** turns the source into WebAssembly text with `compiler.wasm`, assembles it with wabt, and runs the result.
- **Interpreter** runs the source directly with `nara.wasm`.
- **[narai](#try-narai)** opens an interactive Nara console (REPL) with a live stack view.

Compilation and execution each have a 5-second limit. Each run or REPL submission can write up to 1 MiB of output. The stack listing has a separate 1 MiB limit.

## Try narai

```text
narai> include "stdio.nara"
narai> 10 20
narai> +
narai> println
30
```

Watch the **Stack** pane as `10 20` pushes two integers, `+` replaces them with their sum, and `println` prints the result and empties the stack.

The stack, bindings, definitions and memory carry over between submissions, even when you switch modes. If a submission fails or you press **Stop**, the previous state stays intact. Reloading the page ends the session.

- Use **↑** and **↓** to recall input and **Shift+Enter** to insert a new line.
- Try `:type EXPR` to check stack types without running an expression, `:info NAME` to inspect a definition, or `:help` to list commands.
- **Clear** erases the transcript. The `:clear` command empties the stack while keeping definitions. **Reset** starts a fresh session.

The prompt reserves stdin. The browser REPL has no `:load` or `:reload` commands.

## Develop

Building requires Linux x86-64, Node.js (CI uses 24), GNU Make 4.3+, NASM, binutils, and wabt.

```sh
git clone --recurse-submodules https://github.com/omyyys/nara-playground.git
cd nara-playground
npm ci
./build-wasm.sh   # required before starting Vite
npm run dev
```

To run the browser tests, first install Chromium with `npx playwright install chromium`, then use `npm test`.

## Compiler updates

The language, compiler, and standard library live in the `nara/` submodule. Make changes to them upstream, then run `npm run update:nara` to fetch the latest version, rebuild the WebAssembly, and stage the new pin.

Pushes to `main` deploy to GitHub Pages once CI passes.
