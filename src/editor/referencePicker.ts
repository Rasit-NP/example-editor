import { Extension } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import type { Node as ProseMirrorNode, ResolvedPos } from '@tiptap/pm/model'
import {
  NodeSelection,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  type Command,
  type EditorState,
} from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { resolveReference } from '../numbering/numbering'
import { afterComposition } from './composition'
import { startAction } from './exampleCommands'
import { fixJosaAround } from './josaAdjust'
import { runCommand } from './exampleKeymap'
import { getNumbering, getNumberingSettings } from './exampleNumbering'
import { ExampleSelection } from './exampleSelection'
import { createReference } from './reference'
import { createReferencePopup, isReferenceShortcut, type ReferencePopup } from './referencePopup'
import { findExampleBefore, listTargets } from './referenceTargets'

/** 본문이나 예문에 입력하면 참조 목록이 열리는 글자 */
const TRIGGER = '(('

/**
 * 목록이 열려 있는 동안 참조가 들어갈 자리. `((`로 열었으면 그 두 글자의 범위다.
 * 이미 넣은 참조를 고치려고 열었으면 그 참조의 범위이고 `isEdit`이 true다.
 */
interface Place {
  from: number
  to: number
  isEdit?: boolean
}

const pickerKey = new PluginKey<Place | null>('referencePicker')

/** `((`나 Ctrl+K로 참조 목록을 열고, 고른 예문이나 하위 예문의 참조를 넣는다. */
export const ReferencePicker = Extension.create({
  name: 'referencePicker',

  addKeyboardShortcuts() {
    return { 'Mod-k': () => runCommand(this.editor.view, openReferencePicker) }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin<Place | null>({
        key: pickerKey,
        state: {
          init: () => null,
          apply: (tr, place) => {
            const changed: Place | null | undefined = tr.getMeta(pickerKey)
            if (changed !== undefined) return changed
            return place && tr.docChanged
              ? keepPlace(tr.doc, place, {
                  from: tr.mapping.map(place.from),
                  to: tr.mapping.map(place.to, -1),
                })
              : place
          },
        },
        props: {
          handleTextInput: openAfterTrigger,
          handleDOMEvents: { keydown: openWhileComposing },
        },
        view: (view) => showPopup(view),
      }),
    ]
  },
})

/**
 * Ctrl+K와 [참조] 버튼: 커서 자리나 선택한 글의 끝에 참조를 넣는 목록을 연다.
 * 참조 하나를 선택했으면 그 참조가 가리키는 것을 고치는 목록을 연다.
 */
export const openReferencePicker: Command = (_state, dispatch, view) => {
  if (!dispatch || !view) return true
  if (!view.composing) {
    openAtSelection(view)
    return true
  }
  afterComposition(view, () => openAtSelection(view))
  // 조합 중이던 글자를 문서에 확정한다.
  view.dom.blur()
  return true
}

function openAtSelection(view: EditorView) {
  // 초점이 목록으로 간 뒤에는 화면이 넘어가지 않으므로, 열기 전에 커서를 보이게 한다.
  view.dispatch(view.state.tr.scrollIntoView())
  const { doc, selection, tr } = view.state
  if (isReferenceSelection(selection)) {
    view.dispatch(tr.setMeta(pickerKey, { from: selection.from, to: selection.to, isEdit: true }))
    return
  }
  // 전체를 선택했을 때처럼 선택의 끝이 글 밖이면 바로 앞의 글 끝을 쓴다.
  const textEnd = selection.$to.parent.inlineContent
    ? selection.to
    : Selection.near(doc.resolve(selection.to), -1).to
  // 예문을 통째로 선택했으면 하위 예문이 아니라 예문의 글 끝에 넣는다.
  const pos = selection instanceof ExampleSelection ? selection.head : textEnd
  view.dispatch(tr.setMeta(pickerKey, { from: pos, to: pos }))
}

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
      if (placeNow) view.dispatch(view.state.tr.setMeta(pickerKey, placeNow))
    })
    return false
  }
  view.dispatch(tr.setMeta(pickerKey, place))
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

/** 한글을 조합하는 중에는 편집기가 키를 처리하지 않아서, 막지 않으면 Ctrl+K가 주소 표시줄로 간다. */
function openWhileComposing(view: EditorView, event: KeyboardEvent): boolean {
  if (!view.composing || !isReferenceShortcut(event)) return false
  event.preventDefault()
  return runCommand(view, openReferencePicker)
}

/** 목록이 열린 동안 문서가 바뀌면 자리를 따라가고, 자리가 없어졌으면 닫는다. */
function keepPlace(doc: ProseMirrorNode, before: Place, after: Place): Place | null {
  if (before.isEdit) {
    const isKept = after.to - after.from === 1 && doc.nodeAt(after.from)?.type.name === 'reference'
    return isKept ? { ...after, isEdit: true } : null
  }
  if (before.from === before.to) {
    const pos = after.from
    return doc.resolve(pos).parent.inlineContent ? { from: pos, to: pos } : null
  }
  const isKept = after.to - after.from === TRIGGER.length && isTriggerBefore(doc.resolve(after.to))
  return isKept ? after : null
}

/** 플러그인 상태에 따라 목록을 띄우고 닫는다. */
function showPopup(view: EditorView) {
  let popup: ReferencePopup | null = null
  /** 목록을 만드는 동안 다시 불려도 두 번 열지 않는다. 검색 칸의 초점과 선택이 편집기의 갱신을 부를 수 있다. */
  let isOpening = false

  const open = ({ from, to, isEdit }: Place) => {
    const editing = isEdit ? view.state.doc.nodeAt(from) : null
    popup = createReferencePopup({
      targets: listTargets(view.state),
      initialId: findExampleBefore(view.state.doc, to),
      initialIds: editing?.attrs.targetIds,
      getAnchor: () => view.coordsAtPos(pickerKey.getState(view.state)?.to ?? to),
      describe: (ids) =>
        resolveReference(getNumbering(view.state), ids, getNumberingSettings(view.state)).text,
      onChoose: (ids) => (isEdit ? editReference(view, ids) : insertReference(view, ids)),
      onCancel: (query, by) => cancel(view, query, by === 'escape'),
    })
    popup.focus()
  }

  return {
    update: (_view: EditorView, previous: EditorState) => {
      const place = pickerKey.getState(view.state)
      if (isOpening) return
      if (place && !popup) {
        isOpening = true
        try {
          open(place)
        } finally {
          isOpening = false
        }
      } else if (!place && popup) {
        popup.destroy()
        popup = null
      } else if (popup && getNumbering(previous) !== getNumbering(view.state)) {
        popup.setTargets(listTargets(view.state))
      }
    },
    destroy: () => popup?.destroy(),
  }
}

function insertReference(view: EditorView, targetIds: readonly string[]) {
  // 초점이 편집기에 있어야 커서를 따라 화면이 넘어간다.
  view.focus()
  const { state } = view
  const place = pickerKey.getState(state)
  if (!place) return

  const { from, to } = place
  const marks = state.storedMarks ?? state.doc.resolve(to).marks()
  const tr = startAction(state).replaceWith(from, to, createReference(state.schema, targetIds, marks))
  tr.setSelection(TextSelection.create(tr.doc, from + 1)).setMeta(pickerKey, null)
  view.dispatch(tr.scrollIntoView())
  // 이어서 입력하는 글과도 따로 실행 취소되게 한다.
  view.dispatch(closeHistory(view.state.tr))
}

/**
 * 고르던 참조가 가리키는 것만 바꾼다. 글자 모양은 그대로 두고, 바로 뒤의 조사는 새 번호에 맞춘다.
 * 실행 취소 한 번에 돌아온다. 참조는 선택한 채로 둔다.
 */
function editReference(view: EditorView, targetIds: readonly string[]) {
  view.focus()
  const { state } = view
  const place = pickerKey.getState(state)
  if (!place) return

  const node = state.doc.nodeAt(place.from)
  const isSame =
    node?.attrs.targetIds.length === targetIds.length &&
    targetIds.every((id, index) => node.attrs.targetIds[index] === id)
  if (isSame) {
    view.dispatch(state.tr.setMeta(pickerKey, null).scrollIntoView())
    return
  }
  const tr = startAction(state).setNodeAttribute(place.from, 'targetIds', [...targetIds])
  tr.setSelection(NodeSelection.create(tr.doc, place.from)).setMeta(pickerKey, null)
  view.dispatch(fixJosaAround(tr).scrollIntoView())
  view.dispatch(closeHistory(view.state.tr))
}

function isReferenceSelection(selection: Selection): selection is NodeSelection {
  return selection instanceof NodeSelection && selection.node.type.name === 'reference'
}

/**
 * 참조를 넣지 않고 닫는다. `((`로 열었으면 검색 칸에 입력한 글을 그 뒤에 남긴다.
 * 목록 밖을 눌렀을 때 화면을 넘기면 누른 자리가 어긋나므로 `scroll`로 가린다.
 */
function cancel(view: EditorView, query: string, scroll: boolean) {
  view.focus()
  const { tr } = view.state
  const place = pickerKey.getState(view.state)
  if (!place) return

  if (!place.isEdit && place.from < place.to && query !== '') {
    tr.insertText(query, place.to)
    tr.setSelection(TextSelection.create(tr.doc, place.to + query.length))
  }
  if (scroll) tr.scrollIntoView()
  view.dispatch(tr.setMeta(pickerKey, null))
}
