import { Extension } from '@tiptap/core'
import type { ResolvedPos } from '@tiptap/pm/model'
import type { EditorState, Selection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { resolveReference } from '../numbering/numbering'
import { afterComposition } from './composition'
import { runCommand } from './exampleKeymap'
import { getNumbering, getNumberingSettings } from './exampleNumbering'
import { createInlinePicker, type Place } from './inlinePicker'
import { fixJosaAround } from './josaAdjust'
import { createReferencePopup, isReferenceShortcut } from './referencePopup'
import { findExampleBefore, listTargets } from './referenceTargets'

/** 본문이나 예문에 입력하면 참조 목록이 열리는 글자 */
const TRIGGER = '(('

const picker = createInlinePicker({
  nodeName: 'reference',
  isShortcut: isReferenceShortcut,
  createPopup: ({ view, place, editing, getAnchor, choose, cancel }) =>
    createReferencePopup({
      targets: listTargets(view.state),
      initialId: findExampleBefore(view.state.doc, place.to),
      initialIds: editing?.attrs.targetIds,
      getAnchor,
      describe: (ids) =>
        resolveReference(getNumbering(view.state), ids, getNumberingSettings(view.state)).text,
      onChoose: (ids) => choose({ targetIds: [...ids] }),
      onCancel: cancel,
    }),
  refresh: (popup, view, previous) => {
    if (getNumbering(previous) !== getNumbering(view.state)) popup.setTargets(listTargets(view.state))
  },
  isTriggerKept: (doc, { from, to }) =>
    to - from === TRIGGER.length && isTriggerBefore(doc.resolve(to)),
  // 바로 뒤의 조사는 새 번호에 맞춘다. 실행 취소 한 번에 함께 돌아온다.
  finishEdit: fixJosaAround,
  handleTextInput: openAfterTrigger,
})

/** Ctrl+K와 [참조] 버튼으로 참조 목록을 여는 명령 */
export const openReferencePicker = picker.open

/** `((`나 Ctrl+K로 참조 목록을 열고, 고른 예문이나 하위 예문의 참조를 넣는다. */
export const ReferencePicker = Extension.create({
  name: 'referencePicker',

  addKeyboardShortcuts() {
    return { 'Mod-k': () => runCommand(this.editor.view, openReferencePicker) }
  },

  addProseMirrorPlugins: () => [picker.createPlugin()],
})

/**
 * 글을 입력해서 커서 앞이 `((`가 되면 목록을 연다.
 * 붙여넣기, 실행 취소, 커서 옮기기는 이 경로로 오지 않으므로 목록이 열리지 않는다.
 */
function openAfterTrigger(
  view: EditorView,
  _from: number,
  _to: number,
  text: string,
  createDefault: () => EditorState['tr'],
): boolean {
  if (!text.includes('(')) return false
  const tr = createDefault()
  const place = findTrigger(tr.selection)
  if (!place) return false

  if (view.composing) {
    // 조합이 끝나기 전에 초점을 옮기면 입력하던 글자를 잃을 수 있다.
    afterComposition(view, () => {
      const placeNow = findTrigger(view.state.selection)
      if (placeNow) view.dispatch(picker.openAt(view.state.tr, placeNow))
    })
    return false
  }
  view.dispatch(picker.openAt(tr, place))
  return true
}

function findTrigger({ $from, empty }: Selection): Place | null {
  return empty && isTriggerBefore($from)
    ? { from: $from.pos - TRIGGER.length, to: $from.pos }
    : null
}

function isTriggerBefore({ parent, parentOffset }: ResolvedPos): boolean {
  if (!parent.inlineContent || parentOffset < TRIGGER.length) return false
  const before = parent.textBetween(parentOffset - TRIGGER.length, parentOffset, '', '￼')
  return before === TRIGGER
}
