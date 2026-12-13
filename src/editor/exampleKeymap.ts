import { Extension } from '@tiptap/core'
import { chainCommands } from '@tiptap/pm/commands'
import { Plugin, PluginKey, type Command } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import {
  addSubExample,
  backspaceInExample,
  breakLineInExample,
  deleteBeforeExample,
  enterInExample,
  insertExample,
  insertParagraphAtEnd,
  insertParagraphAtStart,
  keepFocusInExample,
  turnSubExampleIntoText,
  turnTextIntoSubExample,
} from './exampleCommands'
import {
  moveAboveFirstExample,
  moveBelowLastExample,
  moveDownAcrossNumberLine,
  moveToEndOfNumberLine,
  moveUpAcrossNumberLine,
} from './exampleCursor'
import {
  moveExampleDown,
  moveExampleUp,
  moveSubExampleDown,
  moveSubExampleUp,
} from './exampleMove'

const KEYS: Record<string, Command> = {
  'Mod-Enter': insertExample,
  Enter: enterInExample,
  'Shift-Enter': breakLineInExample,
  // 본문에서도 키를 받는다. 넘기면 Chrome이 문단을 나눈다.
  'Alt-Enter': chainCommands(addSubExample, () => true),
  Tab: chainCommands(turnTextIntoSubExample, keepFocusInExample),
  'Shift-Tab': chainCommands(turnSubExampleIntoText, keepFocusInExample),
  Backspace: backspaceInExample,
  'Mod-Backspace': backspaceInExample,
  'Shift-Backspace': backspaceInExample,
  Delete: deleteBeforeExample,
  'Mod-Delete': deleteBeforeExample,
  ArrowUp: chainCommands(moveAboveFirstExample, moveUpAcrossNumberLine(false)),
  ArrowDown: chainCommands(moveBelowLastExample, moveDownAcrossNumberLine(false)),
  'Shift-ArrowUp': moveUpAcrossNumberLine(true),
  'Shift-ArrowDown': moveDownAcrossNumberLine(true),
  End: moveToEndOfNumberLine(false),
  'Shift-End': moveToEndOfNumberLine(true),
  'Alt-ArrowUp': moveSubExampleUp,
  'Alt-ArrowDown': moveSubExampleDown,
  'Alt-Shift-ArrowUp': moveExampleUp,
  'Alt-Shift-ArrowDown': moveExampleDown,
}

export function runCommand(view: EditorView, command: Command): boolean {
  return command(view.state, view.dispatch, view)
}

/** 예문을 쓰는 키와, 예문 앞뒤의 빈 곳을 누르는 동작 */
export const ExampleKeymap = Extension.create({
  name: 'exampleKeymap',

  addKeyboardShortcuts() {
    return Object.fromEntries(
      Object.entries(KEYS).map(([key, command]) => [
        key,
        () => runCommand(this.editor.view, command),
      ]),
    )
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('exampleKeymap'),
        props: {
          handleDOMEvents: { click: handleOutsideClick, keydown: blockDefaultWhileComposing },
        },
      }),
    ]
  },
})

/**
 * 한글을 조합하는 중에는 편집기가 키를 처리하지 않으므로, 브라우저의 기본 동작이 그대로 일어난다.
 * Tab은 초점을 밖으로 옮기고 Alt+Enter는 문단을 나눈다. 조합 중인 글과 초점, 문서 구조를 지킨다.
 */
function blockDefaultWhileComposing(view: EditorView, event: KeyboardEvent): boolean {
  if (!view.composing) return false
  const isAltEnter = event.key === 'Enter' && event.altKey
  const isTabInExample = event.key === 'Tab' && keepFocusInExample(view.state)
  if (!isAltEnter && !isTabInExample) return false
  event.preventDefault()
  return true
}

/** 문서가 예문으로 시작하거나 끝날 때 그 위나 아래의 빈 곳을 누르면 일반 문단을 만든다. */
function handleOutsideClick(view: EditorView, event: MouseEvent): boolean {
  // 빈 곳에서 시작해 글을 끌어 선택한 것이면 그대로 둔다.
  if (event.target !== view.dom || !view.state.selection.empty) return false

  const first = view.dom.firstElementChild
  const last = view.dom.lastElementChild
  if (first && event.clientY < first.getBoundingClientRect().top) {
    return runCommand(view, insertParagraphAtStart)
  }
  if (last && event.clientY > last.getBoundingClientRect().bottom) {
    return runCommand(view, insertParagraphAtEnd)
  }
  return false
}
