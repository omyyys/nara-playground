import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from '@codemirror/commands'
import { HighlightStyle, StreamLanguage, StringStream, indentUnit, syntaxHighlighting } from '@codemirror/language'
import { EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view'
import { highlightCode, tags } from '@lezer/highlight'

type State = { quote: string, nameEnd: number, nameStyle: string }

// Reads up to the next :: of a name that ends at state.nameEnd, or the :: itself.
function namePart(stream: StringStream, state: State) {
  if (stream.match('::')) return 'operator'
  const separator = stream.string.indexOf('::', stream.pos)
  stream.pos = separator < 0 ? state.nameEnd : Math.min(separator, state.nameEnd)
  return state.nameStyle
}

// Splits the name just matched, so that each :: gets its own color.
function splitName(stream: StringStream, state: State, style: string) {
  state.nameEnd = stream.pos
  state.nameStyle = style
  stream.pos = stream.start
  return namePart(stream, state)
}

// Follow nara/editor/nara.vim, except that print and println use ordinary identifier styling.
const nara = StreamLanguage.define<State>({
  startState: () => ({ quote: '', nameEnd: 0, nameStyle: '' }),
  token(stream, state) {
    if (stream.sol()) {
      state.quote = ''
      state.nameEnd = 0
    }
    if (stream.pos < state.nameEnd) return namePart(stream, state)
    if (state.quote) {
      if (stream.match(state.quote === '"' ? /^\\(?:[ntr0\\"]|x[\da-fA-F]{2})/ : /^\\[ntr0\\']/)) return 'escape'
      if (stream.eat(state.quote)) state.quote = ''
      else stream.match(/^[^"'\\]+|^\\?./)
      return 'string'
    }
    if (stream.eatSpace()) return null
    if (stream.match(/^;.*/)) return 'comment'
    if (stream.match(/^["']/)) {
      state.quote = stream.current()
      return 'string'
    }
    if (stream.match(/^-?0x[\da-fA-F]+|^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/)) return 'number'
    if (stream.match(/^b(?:!=|[<>]=?|=)/)) return 'operator'
    // Nara permits punctuation inside words, including prelude names like at??, and :: between names.
    if (stream.match(/^[\p{L}_](?:[\p{L}\p{N}_&?!$()@.+*/-]|::(?=[\p{L}_]))*/u)) {
      // Type arguments, as in Array@int64, are read as a separate token.
      const args = /^(ptr|sizeof)@/.test(stream.current()) ? -1 : stream.current().indexOf('@')
      if (args > 0) stream.backUp(stream.current().length - args)
      const word = stream.current()
      if (/^(include|define|const|namespace|private|func|functype|typealias|struct|return|in|end|let|var|if|then|elif|else|while|for|do|break|continue|declare)$/.test(word)) return 'keyword'
      if (/^(u?int(8|16|32|64)|float64|char|ptr|string|bool|any)$|^(ptr@|sizeof@)/.test(word)) return splitName(stream, state, 'typeName')
      if (word.startsWith('__builtin_') || /^(dup|drop|swap|over|reach|argc|argv|envp|__syscall[0-6]__)$/.test(word)) return 'name.standard'
      if (/^(prints|puts|fprints|fputs|eprints|eputs|putc|putchar|printi64|puti64|printu64|printuf64|printf64|putf64|printptr|putptr)$/.test(word)) return 'name.standard'
      if (/^(true|false|NULL|STDIN|STDOUT|STDERR|SYS_[A-Z0-9_]+)$/.test(word)) return 'atom'
      if (/^([bc][+*/-]|c\*s)$/.test(word)) return 'operator'
      return splitName(stream, state, 'variableName')
    }
    if (stream.match(/^@[\p{L}_][\p{L}\p{N}_&?!$()+*/@:-]*/u)) return splitName(stream, state, 'typeName')
    if (stream.match(/^(?:\?\?|!!|\(\))/)) return 'name.standard'
    if (stream.match(/^[+*/%=!<>&|^?~@:-]+/)) return 'operator'
    stream.next()
    return null
  },
  languageData: { commentTokens: { line: ';' } },
})

const colors = HighlightStyle.define([
  { tag: tags.keyword, color: '#c5a1ff' },
  { tag: tags.string, color: '#a9d98e' },
  { tag: tags.escape, color: '#f6cf86' },
  { tag: [tags.number, tags.atom], color: '#ffb575' },
  { tag: tags.typeName, color: '#64d6cb' },
  { tag: tags.variableName, color: '#8cc7ff' },
  { tag: tags.standard(tags.name), color: '#f6cf86' },
  { tag: tags.operator, color: '#ff909e' },
  { tag: tags.comment, color: '#8e99a9', fontStyle: 'italic' },
])

export function highlightExpression(target: HTMLElement, text: string, multiline: boolean) {
  target.replaceChildren()
  function append(value: string, classes: string) {
    if (!classes) return target.append(value)
    const span = document.createElement('span')
    span.className = classes
    span.textContent = value
    target.append(span)
  }

  // Only :end and :cancel are commands inside a :begin block.
  const command = /^(\s*)(:[a-z]+)(?=\s|$)/.exec(text)
  if (command && (!multiline || /^:(end|cancel)$/.test(text.trim()))) {
    target.append(command[1])
    append(command[2], colors.style([tags.keyword])!)
    text = text.slice(command[0].length)
  }
  highlightCode(text, nara.parser.parse(text), colors, append, () => target.append('\n'))
}

export function createEditor(parent: HTMLElement, doc: string, onEdit: (text: string) => void) {
  return new EditorView({
    parent, doc,
    extensions: [
      lineNumbers(), highlightActiveLine(), highlightActiveLineGutter(),
      history(), indentUnit.of('    '),
      keymap.of([
        {
          key: 'Tab',
          run(view) {
            const { state } = view
            if (!state.selection.main.empty) return indentMore(view)
            view.dispatch(state.replaceSelection(state.facet(indentUnit)), {
              scrollIntoView: true, userEvent: 'input.indent',
            })
            return true
          },
          shift: indentLess,
        },
        ...defaultKeymap, ...historyKeymap,
      ]),
      nara, syntaxHighlighting(colors),
      EditorView.theme({}, { dark: true }),
      EditorView.contentAttributes.of({ 'aria-label': 'Nara source' }),
      EditorView.updateListener.of(update => {
        if (update.docChanged) onEdit(update.state.doc.toString())
        if (update.selectionSet || update.docChanged) {
          const pos = update.state.selection.main.head
          const line = update.state.doc.lineAt(pos)
          document.querySelector('#position')!.textContent = `Ln ${line.number}, Col ${pos - line.from + 1}`
        }
      }),
    ],
  })
}
