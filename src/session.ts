import { ConsoleStdout, OpenFile, PreopenDirectory, WASI } from '@bjorn3/browser_wasi_shim'
import type { Run, Session } from './protocol'

// Between submissions no call frames are live. Skip the 16 MiB gap Nara
// reserves between static data (ending at $next) and the allocator ($heap).
function snapshot(exports: WebAssembly.Exports, stack: string): Session {
  const globals: Session['globals'] = {}
  for (const [name, entry] of Object.entries(exports)) {
    if (entry instanceof WebAssembly.Global) globals[name] = entry.value
  }
  const bytes = new Uint8Array((exports.memory as WebAssembly.Memory).buffer)
  const memory = new Blob([
    bytes.subarray(0, Number(globals.next)),
    bytes.subarray(Number(globals.heap), Number(globals.brk)),
  ])
  return { globals, memory, stack }
}

async function restore(exports: WebAssembly.Exports, session: Session) {
  const { globals, memory } = session
  const target = exports.memory as WebAssembly.Memory
  target.grow(Math.ceil((Number(globals.brk) - target.buffer.byteLength) / 65536))
  const bytes = new Uint8Array(await memory.arrayBuffer())
  const dest = new Uint8Array(target.buffer)
  const end = Number(globals.next)
  dest.set(bytes.subarray(0, end))
  dest.set(bytes.subarray(end), Number(globals.heap))
  for (const [name, value] of Object.entries(globals)) {
    // _start allocates fresh argv and envp from the initial frame pointer.
    if (name === 'next') continue
    const entry = exports[name] as WebAssembly.Global
    entry.value = value
  }
}

export async function submission(module: WebAssembly.Module, request: Run, input: OpenFile,
  stdout: ConsoleStdout, stderr: ConsoleStdout, root: PreopenDirectory) {
  let stack = ''
  let committed = false
  const decoder = new TextDecoder()
  // Only the driver can write fd 4. An exit (even status 0), inspection,
  // or failed evaluation must leave the last committed session untouched.
  const commit = new ConsoleStdout(() => {
    committed = true
    wasi.fds[1] = new ConsoleStdout(bytes => {
      stack += decoder.decode(bytes, { stream: true })
      if (stack.length > 1024 * 1024) throw new Error('Stack listing exceeded 1 MiB.')
    })
  })
  const wasi = new WASI(['narai', request.command ?? 'eval'], [], [
    input, stdout, stderr, root, commit,
  ], { debug: false })
  const instance = await WebAssembly.instantiate(module, { wasi_snapshot_preview1: wasi.wasiImport })
  if (request.session) await restore(instance.exports, request.session)
  return () => {
    const code = wasi.start(instance as Parameters<WASI['start']>[0])
    const session = code === 0 && committed
      ? snapshot(instance.exports, stack + decoder.decode()) : undefined
    return { code, session }
  }
}
