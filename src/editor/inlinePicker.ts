import { getNodeType } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import type { Attrs, Node as ProseMirrorNode } from '@tiptap/pm/model'
import {
  NodeSelection,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  type Command,
  type EditorState,
  type Transaction,
} from '@tiptap/pm/state'
import type { EditorProps, EditorView } from '@tiptap/pm/view'
import type { Anchor } from './anchoredPopup'
import { afterComposition } from './composition'
import { startAction } from './exampleCommands'
import { runCommand } from './exampleKeymap'
import { ExampleSelection } from './exampleSelection'

/**
 * 목록이 열려 있는 동안 참조나 인용이 들어갈 자리. 글자를 입력해서 열었으면 그 글자의 범위다.
 * 이미 넣은 것을 고치려고 열었으면 그것의 범위이고 `isEdit`이 true다.
 */
export interface Place {
  from: number
  to: number
  isEdit?: boolean
}

/** 화면에 띄운 목록 */
export interface PickerPopup {
  focus: () => void
  destroy: () => void
}

/** 목록을 띄울 때 알려 주는 것과, 목록에서 고르거나 그만둘 때 부를 것 */
export interface PickerSession {
  view: EditorView
  place: Place
  /** 고치려고 연 참조나 인용. 새로 넣는 것이면 null이다. */
  editing: ProseMirrorNode | null
  getAnchor: () => Anchor
  /** 고른 것을 넣거나, 고치려고 연 것의 값을 바꾼다. */
  choose: (attrs: Attrs) => void
  /** Esc를 누르거나 목록 밖을 눌러서 그냥 닫는다. */
  cancel: (query: string, by: 'escape' | 'outside') => void
}

interface PickerOptions<Popup extends PickerPopup> {
  /** 넣는 노드의 이름 */
  nodeName: 'reference' | 'citation'
  isShortcut: (event: KeyboardEvent) => boolean
  /** 열 수 있으면 true다. 열 수 없으면 까닭을 알리고 false를 돌려준다. */
  canOpen?: (view: EditorView) => boolean
  createPopup: (session: PickerSession) => Popup
  /** 목록이 열린 동안 문서가 바뀌었을 때 목록을 새로 채운다. */
  refresh?: (popup: Popup, view: EditorView, previous: EditorState) => void
  /** 글자를 입력해서 연 자리에 그 글자가 아직 있는지 본다. */
  isTriggerKept?: (doc: ProseMirrorNode, place: Place) => boolean
  /** 이미 넣은 것을 고치는 트랜잭션에 더할 것 */
  finishEdit?: (tr: Transaction) => Transaction
  handleTextInput?: EditorProps['handleTextInput']
}

export interface InlinePicker {
  /** 커서 자리나 선택한 글의 끝에 넣는 목록을 연다. 이미 넣은 것 하나를 선택했으면 고치는 목록을 연다. */
  open: Command
  /** `place`에 넣는 목록을 여는 표시를 붙인다. */
  openAt: (tr: Transaction, place: Place) => Transaction
  createPlugin: () => Plugin<Place | null>
}

/** 참조나 인용처럼 목록에서 골라 커서 자리에 넣는 것의 공통 동작을 만든다. */
export function createInlinePicker<Popup extends PickerPopup>(
  options: PickerOptions<Popup>,
): InlinePicker {
  const { nodeName } = options
  const key = new PluginKey<Place | null>(`${nodeName}Picker`)
  const openAt = (tr: Transaction, place: Place) => tr.setMeta(key, place)

  const openAtSelection = (view: EditorView) => {
    if (options.canOpen && !options.canOpen(view)) return
    // 초점이 목록으로 간 뒤에는 화면이 넘어가지 않으므로, 열기 전에 커서를 보이게 한다.
    view.dispatch(view.state.tr.scrollIntoView())
    const { selection, tr } = view.state
    if (selection instanceof NodeSelection && selection.node.type.name === nodeName) {
      view.dispatch(openAt(tr, { from: selection.from, to: selection.to, isEdit: true }))
      return
    }
    const pos = findInsertPos(view.state)
    view.dispatch(openAt(tr, { from: pos, to: pos }))
  }

  const open: Command = (_state, dispatch, view) => {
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

  /** 한글을 조합하는 중에는 편집기가 키를 처리하지 않아서, 막지 않으면 Ctrl+K가 주소 표시줄로 간다. */
  const openWhileComposing = (view: EditorView, event: KeyboardEvent): boolean => {
    if (!view.composing || !options.isShortcut(event)) return false
    event.preventDefault()
    return runCommand(view, open)
  }

  /** 목록이 열린 동안 문서가 바뀌면 자리를 따라가고, 자리가 없어졌으면 닫는다. */
  const keepPlace = (doc: ProseMirrorNode, before: Place, after: Place): Place | null => {
    if (before.isEdit) {
      const isKept = after.to - after.from === 1 && doc.nodeAt(after.from)?.type.name === nodeName
      return isKept ? { ...after, isEdit: true } : null
    }
    if (before.from === before.to) {
      const pos = after.from
      return doc.resolve(pos).parent.inlineContent ? { from: pos, to: pos } : null
    }
    return options.isTriggerKept?.(doc, after) ? after : null
  }

  const choose = (view: EditorView, attrs: Attrs) => {
    // 초점이 편집기에 있어야 커서를 따라 화면이 넘어간다.
    view.focus()
    const place = key.getState(view.state)
    if (!place) return
    if (!place.isEdit) {
      insertInline(view, place, nodeName, attrs, (tr) => tr.setMeta(key, null))
      return
    }

    // 고르던 것의 값만 바꾼다. 글자 모양은 그대로 두고, 고른 채로 둔다.
    const { state } = view
    const current = state.doc.nodeAt(place.from)?.attrs ?? {}
    const changed = Object.keys(attrs).filter(
      (name) => JSON.stringify(current[name]) !== JSON.stringify(attrs[name]),
    )
    if (changed.length === 0) {
      view.dispatch(state.tr.setMeta(key, null).scrollIntoView())
      return
    }
    const tr = startAction(state)
    for (const name of changed) tr.setNodeAttribute(place.from, name, attrs[name])
    tr.setSelection(NodeSelection.create(tr.doc, place.from)).setMeta(key, null)
    view.dispatch((options.finishEdit?.(tr) ?? tr).scrollIntoView())
    view.dispatch(closeHistory(view.state.tr))
  }

  /**
   * 넣지 않고 닫는다. 글자를 입력해서 열었으면 검색 칸에 입력한 글을 그 뒤에 남긴다.
   * 목록 밖을 눌렀을 때 화면을 넘기면 누른 자리가 어긋나므로 Esc일 때만 넘긴다.
   */
  const cancel = (view: EditorView, query: string, by: 'escape' | 'outside') => {
    view.focus()
    const { tr } = view.state
    const place = key.getState(view.state)
    if (!place) return

    if (!place.isEdit && place.from < place.to && query !== '') {
      tr.insertText(query, place.to)
      tr.setSelection(TextSelection.create(tr.doc, place.to + query.length))
    }
    if (by === 'escape') tr.scrollIntoView()
    view.dispatch(tr.setMeta(key, null))
  }

  /** 플러그인 상태에 따라 목록을 띄우고 닫는다. */
  const showPopup = (view: EditorView) => {
    let popup: Popup | null = null
    /** 목록을 만드는 동안 다시 불려도 두 번 열지 않는다. 검색 칸의 초점과 선택이 편집기의 갱신을 부를 수 있다. */
    let isOpening = false

    return {
      update: (_view: EditorView, previous: EditorState) => {
        const place = key.getState(view.state)
        if (isOpening) return
        if (place && !popup) {
          isOpening = true
          try {
            popup = options.createPopup({
              view,
              place,
              editing: place.isEdit ? view.state.doc.nodeAt(place.from) : null,
              getAnchor: () => view.coordsAtPos(key.getState(view.state)?.to ?? place.to),
              choose: (attrs) => choose(view, attrs),
              cancel: (query, by) => cancel(view, query, by),
            })
            popup.focus()
          } finally {
            isOpening = false
          }
        } else if (!place && popup) {
          popup.destroy()
          popup = null
        } else if (popup) options.refresh?.(popup, view, previous)
      },
      destroy: () => popup?.destroy(),
    }
  }

  return {
    open,
    openAt,
    createPlugin: () =>
      new Plugin<Place | null>({
        key,
        state: {
          init: () => null,
          apply: (tr, place) => {
            const changed: Place | null | undefined = tr.getMeta(key)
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
          ...(options.handleTextInput && { handleTextInput: options.handleTextInput }),
          handleDOMEvents: { keydown: openWhileComposing },
        },
        view: (view) => showPopup(view),
      }),
  }
}

/** 참조나 인용을 새로 넣을 자리. 커서 자리나 선택한 글의 끝이다. */
export function findInsertPos({ doc, selection }: EditorState): number {
  // 예문을 통째로 선택했으면 하위 예문이 아니라 예문의 글 끝에 넣는다.
  if (selection instanceof ExampleSelection) return selection.head
  // 전체를 선택했을 때처럼 선택의 끝이 글 밖이면 바로 앞의 글 끝을 쓴다.
  return selection.$to.parent.inlineContent
    ? selection.to
    : Selection.near(doc.resolve(selection.to), -1).to
}

/** `place`에 참조나 인용을 넣고 커서를 바로 뒤에 둔다. 앞뒤의 입력과 따로 실행 취소된다. */
export function insertInline(
  view: EditorView,
  { from, to }: Place,
  nodeName: 'reference' | 'citation',
  attrs: Attrs,
  finish: (tr: Transaction) => Transaction = (tr) => tr,
) {
  const { state } = view
  const marks = state.storedMarks ?? state.doc.resolve(to).marks()
  const node = getNodeType(nodeName, state.schema).create(attrs, null, marks)
  const tr = startAction(state).replaceWith(from, to, node)
  tr.setSelection(TextSelection.create(tr.doc, from + 1))
  view.dispatch(finish(tr).scrollIntoView())
  // 이어서 입력하는 글과도 따로 실행 취소되게 한다.
  view.dispatch(closeHistory(view.state.tr))
}
