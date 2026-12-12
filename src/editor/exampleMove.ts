import type { Node as ProseMirrorNode, ResolvedPos } from '@tiptap/pm/model'
import {
  NodeSelection,
  TextSelection,
  type Command,
  type EditorState,
  type Selection,
  type Transaction,
} from '@tiptap/pm/state'
import {
  findPlaceInExample,
  isExample,
  isSubExample,
  startAction,
  touchesExample,
} from './exampleCommands'
import { ExampleSelection } from './exampleSelection'

/** 위로 옮기면 -1, 아래로 옮기면 1 */
type Direction = -1 | 1

/**
 * `from`에 있는 예문이나 하위 예문을 `to`로 옮길 수 있는지 본다. `to`는 블록과 블록 사이의 위치다.
 * 예문은 문서 바로 아래에, 하위 예문은 예문 안에서 예문의 글보다 뒤에만 놓인다.
 * 제자리면 옮길 것이 없으므로 false다.
 */
export function canMoveNode(doc: ProseMirrorNode, from: number, to: number): boolean {
  const node = doc.nodeAt(from)
  if (!node || (to >= from && to <= from + node.nodeSize)) return false
  const $to = doc.resolve(to)
  return $to.parent.canReplaceWith($to.index(), $to.index(), node.type)
}

/**
 * 예문이나 하위 예문을 옮긴다. 키보드와 마우스가 함께 쓴다. 옮길 수 없는 자리면 null이다.
 * 빼고 넣는 것을 트랜잭션 하나에서 하므로 옮긴 것과 그 안의 id, 글, 서식이 그대로 남는다.
 * 커서나 선택한 글, 참조, 예문이 옮기는 것 안에 있으면 따라간다.
 */
export function moveNode(state: EditorState, from: number, to: number): Transaction | null {
  const { doc, selection } = state
  const node = doc.nodeAt(from)
  if (!node || !canMoveNode(doc, from, to)) return null

  const end = from + node.nodeSize
  const tr = startAction(state).delete(from, end)
  const movedTo = tr.mapping.map(to)
  tr.insert(movedTo, node)

  const shift = movedTo - from
  if (selection instanceof ExampleSelection) {
    if (selection.from >= from && selection.to <= end) {
      tr.setSelection(ExampleSelection.create(tr.doc, selection.from + shift))
    }
  } else if (selection.from > from && selection.to < end) {
    if (selection instanceof TextSelection) {
      const { anchor, head } = selection
      tr.setSelection(TextSelection.create(tr.doc, anchor + shift, head + shift))
    } else if (selection instanceof NodeSelection) {
      tr.setSelection(NodeSelection.create(tr.doc, selection.from + shift))
    }
  }
  return tr
}

/** 옮길 것을 찾을 선택의 양 끝. 통째로 선택한 것은 그 글에 커서가 있는 것과 같이 본다. */
function findEnds(selection: Selection): { $from: ResolvedPos; $to: ResolvedPos } {
  const { $head } = selection
  return selection instanceof ExampleSelection ? { $from: $head, $to: $head } : selection
}

/**
 * Alt+↑, Alt+↓: 커서가 있는 하위 예문을 한 칸 옮긴다. 예문의 처음이나 끝에서는 이웃 예문으로 넘긴다.
 * 예문 안에서는 옮길 것이 없어도 키를 받아서 브라우저가 다른 동작을 하지 않게 한다.
 */
function moveSubExample(direction: Direction): Command {
  return (state, dispatch) => {
    if (!touchesExample(state.selection)) return false

    const { $from, $to } = findEnds(state.selection)
    const place = findPlaceInExample($from)
    if (!place || !$from.sameParent($to) || !isSubExample(place.block)) return true

    const { example, block, blockPos, blockIndex } = place
    const neighbor = example.maybeChild(blockIndex + direction)
    const target =
      neighbor && isSubExample(neighbor)
        ? stepOver(blockPos, block, neighbor, direction)
        : findPlaceInNeighbor(state.doc, $from.index(0), direction)
    move(state, dispatch, blockPos, target)
    return true
  }
}

/** Alt+Shift+↑, Alt+Shift+↓: 커서가 있는 예문을 바로 위나 아래의 블록과 자리를 바꾼다. */
function moveExample(direction: Direction): Command {
  return (state, dispatch) => {
    if (!touchesExample(state.selection)) return false

    const { $from, $to } = findEnds(state.selection)
    const place = findPlaceInExample($from)
    if (!place || $from.before(1) !== $to.before(1)) return true

    const { example, examplePos } = place
    const neighbor = state.doc.maybeChild($from.index(0) + direction)
    const target = neighbor && stepOver(examplePos, example, neighbor, direction)
    move(state, dispatch, examplePos, target)
    return true
  }
}

export const moveSubExampleUp = moveSubExample(-1)
export const moveSubExampleDown = moveSubExample(1)
export const moveExampleUp = moveExample(-1)
export const moveExampleDown = moveExample(1)

function move(
  state: EditorState,
  dispatch: ((tr: Transaction) => void) | undefined,
  from: number,
  to: number | null,
) {
  const tr = to === null ? null : moveNode(state, from, to)
  if (tr) dispatch?.(tr.scrollIntoView())
}

/** 바로 옆 블록 너머의 위치 */
function stepOver(
  pos: number,
  node: ProseMirrorNode,
  neighbor: ProseMirrorNode,
  direction: Direction,
): number {
  return direction < 0 ? pos - neighbor.nodeSize : pos + node.nodeSize + neighbor.nodeSize
}

/**
 * 문서 순서로 바로 앞이나 뒤에 있는 예문에서 하위 예문이 들어갈 위치를 찾는다.
 * 앞 예문이면 맨 뒤, 뒤 예문이면 첫 하위 예문 자리다. 사이의 일반 문단은 건너뛴다.
 */
function findPlaceInNeighbor(
  doc: ProseMirrorNode,
  index: number,
  direction: Direction,
): number | null {
  for (let i = index + direction; i >= 0 && i < doc.childCount; i += direction) {
    const example = doc.child(i)
    if (!isExample(example)) continue
    const start = doc.resolve(0).posAtIndex(i) + 1
    // 첫 하위 예문 자리는 예문의 글 바로 뒤다.
    return start + (direction < 0 ? example.content.size : example.child(0).nodeSize)
  }
  return null
}
