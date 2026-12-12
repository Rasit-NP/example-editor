import { Extension } from '@tiptap/core'
import { chainCommands } from '@tiptap/pm/commands'
import { Plugin, PluginKey, type Command } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import {
  backspaceInExample,
  breakLineInExample,
  deleteBeforeExample,
  enterInExample,
  insertExample,
  insertParagraphAtEnd,
  insertParagraphAtStart,
  keepFocusInExample,
  moveAboveFirstExample,
  moveBelowLastExample,
  turnSubExampleIntoText,
  turnTextIntoSubExample,
} from './exampleCommands'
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
  Tab: chainCommands(turnTextIntoSubExample, keepFocusInExample),
  'Shift-Tab': chainCommands(turnSubExampleIntoText, keepFocusInExample),
  Backspace: backspaceInExample,
  'Mod-Backspace': backspaceInExample,
  'Shift-Backspace': backspaceInExample,
  Delete: deleteBeforeExample,
  'Mod-Delete': deleteBeforeExample,
  ArrowUp: moveAboveFirstExample,
  ArrowDown: moveBelowLastExample,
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
          handleDOMEvents: { click: handleOutsideClick, keydown: holdFocusWhileComposing },
        },
      }),
    ]
  },
})

/**
 * 한글을 조합하는 중에는 편집기가 키를 처리하지 않으므로, Tab을 누르면 초점이 밖으로 나간다.
 * 예문 안이면 조합 중인 글과 초점을 그대로 지킨다.
 */
function holdFocusWhileComposing(view: EditorView, event: KeyboardEvent): boolean {
  if (!view.composing || event.key !== 'Tab' || !keepFocusInExample(view.state)) return false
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
