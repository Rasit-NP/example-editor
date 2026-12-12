import { getNodeType } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import type { Node as ProseMirrorNode, ResolvedPos } from '@tiptap/pm/model'
import {
  Selection,
  TextSelection,
  type Command,
  type EditorState,
  type Transaction,
} from '@tiptap/pm/state'
import { createId } from './exampleIds'

/** 예문 안의 커서 위치 */
interface PlaceInExample {
  example: ProseMirrorNode
  examplePos: number
  /** 커서가 들어 있는 본문이나 하위 예문 */
  block: ProseMirrorNode
  blockPos: number
  /** 예문 안에서 `block`의 순서. 0부터 센다. */
  blockIndex: number
}

export function findPlaceInExample($pos: ResolvedPos): PlaceInExample | null {
  // 예문은 문서 바로 아래에, 본문과 하위 예문은 예문 바로 아래에만 있다.
  if ($pos.depth < 2 || $pos.node(1).type.name !== 'example') return null
  return {
    example: $pos.node(1),
    examplePos: $pos.before(1),
    block: $pos.node(2),
    blockPos: $pos.before(2),
    blockIndex: $pos.index(1),
  }
}

/** 선택 영역의 어느 한쪽이라도 예문에 걸쳐 있는지 본다. */
export function touchesExample({ $from, $to }: Selection): boolean {
  return findPlaceInExample($from) !== null || findPlaceInExample($to) !== null
}


export function isExample(node: ProseMirrorNode | null | undefined): boolean {
  return node?.type.name === 'example'
}

export function isSubExample(node: ProseMirrorNode): boolean {
  return node.type.name === 'subExample'
}

function isEmptyParagraph(node: ProseMirrorNode | null | undefined): boolean {
  return node?.type.name === 'paragraph' && node.content.size === 0
}

/** 바로 전에 입력한 글과 따로 실행 취소되게 한다. */
export function startAction(state: EditorState): Transaction {
  return closeHistory(state.tr)
}

function createSubExample(state: EditorState): ProseMirrorNode {
  return getNodeType('subExample', state.schema).create({ id: createId() })
}

/** 본문이 빈 예문을 커서가 있는 블록 아래에 넣는다. 빈 문단이면 그 문단을 예문으로 바꾼다. */
export const insertExample: Command = (state, dispatch) => {
  if (!dispatch) return true

  const { $head, empty } = state.selection
  const example = getNodeType('example', state.schema).create(
    { id: createId() },
    getNodeType('exampleText', state.schema).create(),
  )
  const tr = startAction(state)

  let examplePos: number
  if (empty && $head.depth > 0 && isEmptyParagraph($head.node(1))) {
    examplePos = $head.before(1)
    tr.replaceWith(examplePos, $head.after(1), example)
  } else {
    examplePos = $head.depth > 0 ? $head.after(1) : $head.pos
    tr.insert(examplePos, example)
  }

  dispatch(tr.setSelection(TextSelection.create(tr.doc, examplePos + 2)).scrollIntoView())
  return true
}

/** 본문을 남긴 채 빈 하위 예문을 추가한다. 커서가 본문에 있으면 마지막에 넣는다. */
export const addSubExample: Command = (state, dispatch) => {
  const place = findPlaceInExample(state.selection.$head)
  if (!place) return false
  if (!dispatch) return true

  const pos = isSubExample(place.block)
    ? place.blockPos + place.block.nodeSize
    : place.examplePos + place.example.nodeSize - 1
  const tr = startAction(state).insert(pos, createSubExample(state))
  dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView())
  return true
}

/** Tab: 하위 예문이 없는 예문의 본문을 첫 하위 예문으로 바꾼다. */
export const turnTextIntoSubExample: Command = (state, dispatch) => {
  const { $from, $to } = state.selection
  const place = findPlaceInExample($from)
  if (!place || !$from.sameParent($to)) return false
  if (isSubExample(place.block) || place.example.childCount > 1) return false

  const subExample = getNodeType('subExample', state.schema)
  dispatch?.(
    startAction(state)
      .setNodeMarkup(place.blockPos, subExample, { id: createId() })
      .scrollIntoView(),
  )
  return true
}

/** Shift+Tab: 예문에 하나뿐인 하위 예문을 본문으로 되돌린다. */
export const turnSubExampleIntoText: Command = (state, dispatch) => {
  const { $from, $to } = state.selection
  const place = findPlaceInExample($from)
  if (!place || !$from.sameParent($to)) return false
  if (!isSubExample(place.block) || place.example.childCount > 1) return false

  const exampleText = getNodeType('exampleText', state.schema)
  dispatch?.(startAction(state).setNodeMarkup(place.blockPos, exampleText).scrollIntoView())
  return true
}

/** 예문 안에서는 할 일이 없는 Tab도 받아서 초점이 편집기 밖으로 나가지 않게 한다. */
export const keepFocusInExample: Command = (state) => touchesExample(state.selection)

/** Enter: 다음 하위 예문을 만들거나, 예문 아래의 일반 문단으로 나온다. */
export const enterInExample: Command = (state, dispatch) => {
  if (!touchesExample(state.selection)) return false
  if (!dispatch) return true

  const tr = startAction(state)
  const marks = state.storedMarks ?? state.selection.$from.marks()

  // 여러 문단이나 하위 예문에 걸친 선택은 먼저 지우고, 남은 자리에서 이어 간다.
  if (!tr.selection.$from.sameParent(tr.selection.$to)) tr.deleteSelection()

  const place = findPlaceInExample(tr.selection.$from)
  if (!place) {
    tr.split(tr.selection.from)
  } else if (isSubExample(place.block) && place.block.content.size === 0) {
    removeSubExample(tr, place)
    moveBelowExample(tr, place.examplePos)
  } else if (!isSubExample(place.block) && place.example.childCount === 1) {
    moveBelowExample(tr, place.examplePos)
  } else {
    tr.deleteSelection()
    splitIntoSubExample(tr, state)
    tr.ensureMarks(marks)
  }

  dispatch(tr.scrollIntoView())
  return true
}

/** 커서 뒤의 글을 새 하위 예문으로 나눈다. */
function splitIntoSubExample(tr: Transaction, state: EditorState) {
  const { $from } = tr.selection
  const place = findPlaceInExample($from)
  if (!place) return

  if (isSubExample(place.block) && place.block.content.size > 0 && $from.parentOffset === 0) {
    // 맨 앞에서 나누면 글이 모두 뒤로 간다. 글이 원래 id를 지키도록 앞에 빈 것을 끼운다.
    tr.insert(place.blockPos, createSubExample(state))
    return
  }

  // 나누는 기본 동작은 id까지 복사하므로 새 하위 예문의 속성을 직접 정한다.
  tr.split($from.pos, 1, [
    { type: getNodeType('subExample', state.schema), attrs: { id: createId() } },
  ])
}

/** 하위 예문을 지운다. 하나뿐이면 예문이 비지 않도록 빈 본문으로 바꾼다. */
function removeSubExample(tr: Transaction, { example, block, blockPos }: PlaceInExample) {
  if (example.childCount === 1) {
    tr.setNodeMarkup(blockPos, getNodeType('exampleText', tr.doc.type.schema))
  } else {
    tr.delete(blockPos, blockPos + block.nodeSize)
  }
}

/** 예문 바로 아래의 빈 문단으로 커서를 옮긴다. 없으면 만든다. */
function moveBelowExample(tr: Transaction, examplePos: number) {
  const below = examplePos + (tr.doc.nodeAt(examplePos)?.nodeSize ?? 0)
  if (!isEmptyParagraph(tr.doc.nodeAt(below))) {
    tr.insert(below, getNodeType('paragraph', tr.doc.type.schema).create())
  }
  tr.setSelection(TextSelection.create(tr.doc, below + 1))
}

/**
 * Backspace: 빈 하위 예문을 지우거나 빈 예문을 일반 문단으로 바꾼다.
 * 글이 있는 예문의 맨 앞에서는 예문이 풀리거나 통째로 선택되지 않게 막는다.
 */
export const backspaceInExample: Command = (state, dispatch) => {
  const { $from, empty } = state.selection
  const place = findPlaceInExample($from)
  if (!empty || !place || $from.parentOffset > 0) return false

  const { example, examplePos, block, blockPos, blockIndex } = place

  if (block.content.size > 0) {
    // 같은 예문의 앞쪽 글과 합치는 것은 기본 동작에 맡긴다.
    if (blockIndex > 0) return false
    const before = state.doc.resolve(examplePos).nodeBefore
    if (before && isEmptyParagraph(before)) {
      dispatch?.(
        startAction(state)
          .delete(examplePos - before.nodeSize, examplePos)
          .scrollIntoView(),
      )
    }
    return true
  }

  if (!dispatch) return true
  const tr = startAction(state)
  if (isSubExample(block)) {
    removeSubExample(tr, place)
    if (example.childCount > 1) {
      const $gap = tr.doc.resolve(blockPos)
      tr.setSelection(Selection.findFrom($gap, -1, true) ?? Selection.near($gap))
    }
  } else if (example.childCount === 1) {
    const paragraph = getNodeType('paragraph', state.schema).create()
    tr.replaceWith(examplePos, examplePos + example.nodeSize, paragraph)
    tr.setSelection(TextSelection.create(tr.doc, examplePos + 1))
  } else {
    // 하위 예문이 있는 예문의 빈 본문은 본문만 지운다.
    tr.delete(blockPos, blockPos + block.nodeSize)
    tr.setSelection(Selection.near(tr.doc.resolve(blockPos)))
  }
  dispatch(tr.scrollIntoView())
  return true
}

/**
 * Delete: 블록 끝에서 바로 뒤의 예문이 풀리거나 통째로 선택되지 않게 막는다.
 * 빈 문단에서 누르면 그 문단만 지운다.
 */
export const deleteBeforeExample: Command = (state, dispatch) => {
  const { $from, empty } = state.selection
  if (!empty || $from.depth === 0 || $from.parentOffset < $from.parent.content.size) return false

  const block = $from.node(1)
  const isLastPart = $from.depth === 1 || $from.index(1) === block.childCount - 1
  if (!isLastPart || !isExample(state.doc.nodeAt($from.after(1)))) return false

  if (isEmptyParagraph(block)) {
    const tr = startAction(state).delete($from.before(1), $from.after(1))
    dispatch?.(tr.setSelection(Selection.near(tr.doc.resolve($from.before(1)))).scrollIntoView())
  }
  return true
}

/** Shift+Enter: 같은 본문이나 하위 예문 안에서 줄을 바꾼다. */
export const breakLineInExample: Command = (state, dispatch) => {
  const { $from, $to } = state.selection
  if (!findPlaceInExample($from) || !$from.sameParent($to)) return false

  const marks = state.storedMarks ?? $from.marks()
  const lineBreak = getNodeType('hardBreak', state.schema).create()
  dispatch?.(
    startAction(state).replaceSelectionWith(lineBreak).ensureMarks(marks).scrollIntoView(),
  )
  return true
}

/** 예문으로 시작하는 문서의 맨 앞에 일반 문단을 만들고 커서를 옮긴다. */
export const insertParagraphAtStart: Command = (state, dispatch) => {
  if (!isExample(state.doc.firstChild)) return false
  if (dispatch) insertParagraphAt(0, state, dispatch)
  return true
}

/** 예문으로 끝나는 문서의 맨 뒤에 일반 문단을 만들고 커서를 옮긴다. */
export const insertParagraphAtEnd: Command = (state, dispatch) => {
  if (!isExample(state.doc.lastChild)) return false
  if (dispatch) insertParagraphAt(state.doc.content.size, state, dispatch)
  return true
}

function insertParagraphAt(pos: number, state: EditorState, dispatch: (tr: Transaction) => void) {
  const tr = startAction(state).insert(pos, getNodeType('paragraph', state.schema).create())
  dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView())
}

/** ↑: 문서 맨 앞 예문의 첫 줄에서 누르면 그 위에 문단을 만든다. */
export const moveAboveFirstExample: Command = (state, dispatch, view) => {
  const { $from, empty } = state.selection
  const place = findPlaceInExample($from)
  if (!empty || !place || place.examplePos > 0 || place.blockIndex > 0) return false
  if (!view?.endOfTextblock('up')) return false
  return insertParagraphAtStart(state, dispatch)
}

/** ↓: 문서 맨 끝 예문의 마지막 줄에서 누르면 그 아래에 문단을 만든다. */
export const moveBelowLastExample: Command = (state, dispatch, view) => {
  const { $from, empty } = state.selection
  const place = findPlaceInExample($from)
  if (!empty || !place || place.blockIndex < place.example.childCount - 1) return false
  if (place.examplePos + place.example.nodeSize < state.doc.content.size) return false
  if (!view?.endOfTextblock('down')) return false
  return insertParagraphAtEnd(state, dispatch)
}
