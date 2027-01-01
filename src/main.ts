import { createEditor } from './editor'
import type { Mode } from './protocol'
import { createRepl } from './repl'
import { createRunner } from './runner'
import recursion from './examples/recursion.nara?raw'
import loops from './examples/loops.nara?raw'
import structs from './examples/structs.nara?raw'
import heap from './examples/heap.nara?raw'
import mapFilter from './examples/map_filter.nara?raw'
import linalg from './examples/linalg.nara?raw'
import mandelbrot from './examples/mandelbrot.nara?raw'

const square = `include "stdio.nara"

func square int64 : int64 in
    dup *
end

5 square println`

const examples = {
  Square: square,
  Recursion: recursion,
  Loops: loops,
  Structs: structs,
  'Heap memory': heap,
  'Map and filter': mapFilter,
  'Linear algebra': linalg,
  Mandelbrot: mandelbrot,
}

const select = document.querySelector<HTMLSelectElement>('#examples')!
const stdin = document.querySelector<HTMLTextAreaElement>('#stdin')!
const run = document.querySelector<HTMLButtonElement>('#run')!
const interpreter = document.querySelector<HTMLButtonElement>('#interpreter')!
const compiler = document.querySelector<HTMLButtonElement>('#compiler')!
const narai = document.querySelector<HTMLButtonElement>('#narai')!
const resetSession = document.querySelector<HTMLButtonElement>('#reset')!
const stop = document.querySelector<HTMLButtonElement>('#stop')!
const clear = document.querySelector<HTMLButtonElement>('#clear')!
const saved = document.querySelector('#saved')!
const status = document.querySelector('#status')!
const elapsed = document.querySelector('#elapsed')!
const compilation = document.querySelector<HTMLElement>('#compilation')!
const compiled = document.querySelector('#compiled')!
const detail = document.querySelector('#detail')!
const stdout = document.querySelector('#stdout')!
const stderr = document.querySelector('#stderr')!
const draft = 'nara.source'

let initial = square
try {
  initial = localStorage.getItem(draft) ?? square
} catch {
  saved.textContent = 'Local storage unavailable'
}

for (const [name, text] of Object.entries(examples)) {
  select.add(new Option(name, text.trimEnd().replaceAll('\r\n', '\n')))
}

function showExample(text: string) {
  select.value = text
  if (select.selectedIndex === -1) select.value = ''
}

showExample(initial)
const editor = createEditor(document.querySelector('#editor')!, initial, text => {
  showExample(text)
  try {
    localStorage.setItem(draft, text)
    saved.textContent = 'Saved locally'
  } catch {
    saved.textContent = 'Could not save draft'
  }
})

select.onchange = () => {
  editor.dispatch({
    changes: { from: 0, to: editor.state.doc.length, insert: select.value },
    selection: { anchor: 0 }, scrollIntoView: true,
  })
  reset()
  editor.focus()
}

let mode: Mode = 'interpreter'

function setMode(next: Mode) {
  if (mode === next) return
  const interactive = next === 'narai'
  document.body.dataset.mode = mode = next
  select.hidden = run.hidden = interactive
  resetSession.hidden = !interactive
  narai.ariaPressed = String(interactive)
  interpreter.ariaPressed = String(mode === 'interpreter')
  compiler.ariaPressed = String(mode === 'compiler')
  compilation.hidden = mode !== 'compiler'
  reset()
  if (interactive) repl.focus()
  else editor.requestMeasure()
}

interpreter.onclick = () => setMode('interpreter')
compiler.onclick = () => setMode('compiler')
narai.onclick = () => setMode('narai')

function reset() {
  stdout.textContent = stderr.textContent = detail.textContent = ''
  compiled.textContent = elapsed.textContent = '—'
  status.textContent = document.body.dataset.state = 'Ready'
}

let started: number
let ticker: number | undefined
let activeTimer: Element

function showTime(ms: number) {
  activeTimer.textContent = ms < 1000 ? ms.toFixed(1) + ' ms' : (ms / 1000).toFixed(3) + ' s'
}

const runner = createRunner((state, message, elapsedMs) => {
  const busy = state === 'Loading' || state === 'Compiling' || state === 'Running'
  interpreter.disabled = compiler.disabled = narai.disabled = busy
  run.disabled = select.disabled = clear.disabled = resetSession.disabled = busy
  stop.disabled = !busy
  document.body.dataset.state = state
  if (mode === 'narai') return repl.status(state, busy, message)
  if (ticker !== undefined) {
    clearInterval(ticker)
    ticker = undefined
    // Stopping or timing out terminates the worker before it can report a duration.
    showTime(elapsedMs ?? performance.now() - started)
  }
  if (state === 'Compiling' || state === 'Running') {
    activeTimer = state === 'Compiling' ? compiled : elapsed
    started = performance.now()
    showTime(0)
    ticker = window.setInterval(() => showTime(performance.now() - started), 50)
  }
  status.textContent = state
  const silent = state === 'Completed' && !stdout.textContent && !stderr.textContent
  detail.textContent = silent ? 'No output · ' + message : message ?? ''
}, (out, err) => {
  if (mode === 'narai') return repl.output(out, err)
  if (out) stdout.append(out)
  if (err) stderr.append(err)
}, stack => repl.showStack(stack))

const repl = createRepl(runner, () => setMode('interpreter'))
resetSession.onclick = repl.reset

function start() {
  if (run.disabled || mode === 'narai') return
  reset()
  runner.run(mode, editor.state.doc.toString(), stdin.value)
}

clear.onclick = reset
run.onclick = start
stop.onclick = runner.stop
const dialog = document.querySelector('dialog')!
document.querySelector<HTMLButtonElement>('#info')!.onclick = () => dialog.showModal()
document.addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !dialog.open) {
    event.preventDefault()
    if (!event.repeat) start()
  }
})

document.querySelector<HTMLButtonElement>('#copy')!.onclick = async () => {
  try {
    await navigator.clipboard.writeText(editor.state.doc.toString())
    saved.textContent = 'Source copied'
  } catch {
    saved.textContent = 'Clipboard unavailable'
  }
}
