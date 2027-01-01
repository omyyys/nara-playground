import { highlightExpression } from './editor'
import type { createRunner, Status } from './runner'

const help = `:stack, :s     Show values and types
:type EXPR     Check stack types without running EXPR
:info NAME     Inspect a definition
:begin         Enter multiple lines, then :end to submit or :cancel to discard
:clear         Empty the stack and keep definitions
:reset         Start a fresh session
:help, :h      Show commands
:quit, :q      End this session and return to the interpreter

Ctrl+C cancels input or stops execution. Guest programs cannot read stdin.`

export function createRepl(runner: ReturnType<typeof createRunner>, quit: () => void) {
  const terminal = document.querySelector<HTMLElement>('#terminal')!
  const transcript = document.querySelector<HTMLElement>('#transcript')!
  const label = document.querySelector('.prompt label')!
  const input = document.querySelector<HTMLTextAreaElement>('#expression')!
  const preview = document.querySelector<HTMLElement>('.expression pre')!
  const clear = document.querySelector<HTMLButtonElement>('#clear-console')!
  const state = document.querySelector('#repl-status')!
  const table = document.querySelector<HTMLTableElement>('#stack table')!
  const depth = document.querySelector('#depth')!
  const history: string[] = []
  let position = 0
  let draft = ''
  let lines: string[] | undefined
  let result: HTMLPreElement

  function resize() {
    input.style.height = 'auto'
    input.style.height = input.scrollHeight + 'px'
    terminal.scrollTop = terminal.scrollHeight
  }

  function refresh() {
    highlightExpression(preview, input.value, !!lines)
    resize()
  }

  function focus() {
    input.focus()
    refresh()
  }

  function prompt(value = '') {
    label.textContent = lines ? '...>' : 'narai>'
    input.value = value
    focus()
  }

  function reset() {
    runner.resetSession()
    lines = undefined
    transcript.replaceChildren()
    state.textContent = ''
    position = history.length
    prompt()
  }

  function output(out: string, err = '') {
    if (out) result.append(out)
    if (err) {
      const error = document.createElement('span')
      error.className = 'error'
      error.textContent = err
      result.append(error)
    }
    terminal.scrollTop = terminal.scrollHeight
  }

  function submit() {
    const text = input.value
    const command = text.trim()
    if (!lines && !command) return prompt()
    if (text && text !== history.at(-1)) history.push(text)
    position = history.length
    const echo = document.createElement('pre')
    const prefix = document.createElement('span')
    prefix.className = 'prefix'
    prefix.textContent = label.textContent + ' '
    echo.append(prefix)
    while (preview.firstChild) echo.append(preview.firstChild)
    result = document.createElement('pre')
    transcript.append(echo, result)
    state.textContent = ''

    if (lines) {
      if (command === ':end') {
        if (lines.length) runner.run('narai', lines.join('\n'), '')
        lines = undefined
      } else if (command === ':cancel') lines = undefined
      else lines.push(text)
    } else if (command === ':begin') lines = []
    else if (command === ':reset') {
      runner.resetSession()
      output('[]\n')
    } else if (command === ':quit' || command === ':q') {
      reset()
      return quit()
    } else if (command === ':help' || command === ':h') output(help)
    else if (command === ':s' || command === ':stack') runner.run('narai', '', '', ':stack')
    else if (command === ':clear') runner.run('narai', '', '', ':clear')
    else if (command.startsWith(':')) {
      const name = command.split(/\s/, 1)[0]
      const arg = command.slice(name.length).trim()
      if (name !== ':type' && name !== ':info') output('', 'narai: unknown command (try :help)\n')
      else if (!arg) output('', name === ':type' ? 'usage: :type EXPR\n' : 'usage: :info NAME\n')
      else runner.run('narai', arg, '', name)
    } else runner.run('narai', command, '')
    prompt()
  }

  new ResizeObserver(() => {
    if (terminal.clientWidth) resize()
  }).observe(terminal)
  input.oninput = refresh
  input.onkeydown = event => {
    if (event.isComposing) return
    if (event.ctrlKey && event.key === 'c' && input.selectionStart === input.selectionEnd) {
      event.preventDefault()
      if (input.readOnly) runner.stop()
      lines = undefined
      position = history.length
      prompt()
    }
    if (input.readOnly) return
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      if (!event.repeat) submit()
    }
    const up = event.key === 'ArrowUp'
    if (!up && event.key !== 'ArrowDown') return
    if (event.shiftKey || input.selectionStart !== input.selectionEnd) return
    const cursor = input.selectionStart
    if ((up ? input.value.slice(0, cursor) : input.value.slice(cursor)).includes('\n')) return
    event.preventDefault()
    if (position === history.length) draft = input.value
    position = Math.max(0, Math.min(history.length, position + (up ? -1 : 1)))
    prompt(history[position] ?? draft)
  }

  clear.onclick = () => {
    transcript.replaceChildren()
    focus()
  }
  terminal.onclick = () => {
    if (window.getSelection()?.isCollapsed) input.focus()
  }

  function status(status: Status, busy: boolean, message?: string) {
    input.readOnly = clear.disabled = busy
    state.textContent = busy ? status : ''
    if (status === 'Stopped') output('', 'narai: interrupted\n')
    if (status === 'Error' && message && !message.startsWith('Exit code ')) output('', message)
    if (!busy) focus()
  }

  function showStack(stack: string) {
    const body = table.tBodies[0]
    body.replaceChildren()
    // Native narai prints one row per entry, top first, with escaped characters.
    for (const row of stack.matchAll(/^  (\d+)  (\S+)  (.+?)(?:  <- top)?$/gm)) {
      const tr = body.insertRow()
      for (const value of row.slice(1)) tr.insertCell().textContent = value
    }
    table.hidden = !body.rows.length
    depth.textContent = table.hidden ? 'Empty' : String(body.rows.length)
    table.parentElement!.scrollTop = 0
  }

  return { focus, reset, status, output, showStack }
}
