import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, Selection, type Command, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { startAction } from './exampleCommands'
import { runCommand } from './exampleKeymap'
import { ExampleSelection } from './exampleSelection'
import { readSelectedContent, removeSelectedContent, setCursorAt } from './selectedContent'

/** 통째로 선택한 예문이나 하위 예문을 화면에 표시하고, 선택한 동안의 키를 처리한다. */
export const ExampleSelecting = Extension.create({
  name: 'exampleSelecting',
  // 선택한 것을 지우거나 바꾸는 편집기의 기본 키보다 먼저 받는다.
  priority: 1000,

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('exampleSelecting'),
        props: {
          decorations: highlightSelected,
          handleKeyDown,
          handleKeyPress: (view) => {
            // 선택한 것을 글자로 바꾸지 않고, 글의 끝에 이어서 입력한다.
            moveToEnd(view)
            return false
          },
        },
      }),
    ]
  },
})

function highlightSelected({ doc, selection }: EditorState): DecorationSet | null {
  if (!(selection instanceof ExampleSelection)) return null
  const { from, to } = selection
  return DecorationSet.create(doc, [Decoration.node(from, to, { class: 'selected' })])
}

const removeSelectedExample: Command = (state, dispatch) => {
  const content = readSelectedContent(state.doc, state.selection)
  if (!content) return false
  const tr = startAction(state)
  dispatch?.(setCursorAt(tr, removeSelectedContent(tr, content)).scrollIntoView())
  return true
}

function handleKeyDown(view: EditorView, event: KeyboardEvent): boolean {
  const { doc, selection } = view.state
  if (!(selection instanceof ExampleSelection) || event.altKey) return false

  // 한글을 조합하기 시작하는 키다. 조합이 시작되기 전에 글의 끝에 커서를 둔다.
  if (event.keyCode === 229 && !event.ctrlKey) {
    moveToEnd(view)
    return false
  }
  switch (event.key) {
    case 'Backspace':
      return runCommand(view, removeSelectedExample)
    case 'Delete':
      // Shift+Delete는 Windows의 잘라내기다.
      return !event.shiftKey && runCommand(view, removeSelectedExample)
    case 'Enter':
      // 선택한 것이 지워지지 않게 키만 받는다. Ctrl+Enter는 새 예문을 넣는 키다.
      return !event.ctrlKey
    case 'Home':
    case 'End': {
      const isStart = event.key === 'Home'
      const inText = isStart ? selection.cursorAtStart : selection.cursorAtEnd
      const inDocument = isStart ? Selection.atStart(doc) : Selection.atEnd(doc)
      moveCursor(view, event.ctrlKey ? inDocument : inText)
      return true
    }
    case 'ArrowLeft':
    case 'ArrowUp':
      moveCursor(view, selection.cursorAtStart)
      return true
    case 'ArrowRight':
    case 'ArrowDown':
      moveCursor(view, selection.cursorAtEnd)
      return true
    default:
      return false
  }
}

function moveToEnd(view: EditorView) {
  const { selection } = view.state
  if (selection instanceof ExampleSelection) moveCursor(view, selection.cursorAtEnd)
}

function moveCursor(view: EditorView, selection: Selection) {
  view.dispatch(view.state.tr.setSelection(selection).scrollIntoView())
}
