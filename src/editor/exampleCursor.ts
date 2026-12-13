import type { ResolvedPos } from '@tiptap/pm/model'
import type { Command } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import {
  findPlaceInExample,
  hasSubOnNumberLine,
  insertParagraphAtEnd,
  insertParagraphAtStart,
  isExample,
} from './exampleCommands'

/** ↑: 문서 맨 앞 예문의 첫 줄에서 누르면 그 위에 문단을 만든다. */
export const moveAboveFirstExample: Command = (state, dispatch, view) => {
  const { $from, empty } = state.selection
  const place = findPlaceInExample($from)
  if (!empty || !place || place.examplePos > 0) return false
  // 번호와 한 줄에 놓인 첫 하위 예문도 예문의 첫 줄이다.
  if (place.blockIndex > (hasSubOnNumberLine(place.example) ? 1 : 0)) return false
  if (!view?.endOfTextblock('up')) return false
  return insertParagraphAtStart(state, dispatch)
}

/** ↓: 문서 맨 끝 예문의 마지막 줄에서 누르면 그 아래에 문단을 만든다. */
export const moveBelowLastExample: Command = (state, dispatch, view) => {
  const { $from, empty } = state.selection
  const place = findPlaceInExample($from)
  if (!view || !empty || !place) return false
  const { example, examplePos, blockIndex } = place
  if (examplePos + example.nodeSize < state.doc.content.size) return false

  if (isBeforeSubOnNumberLine($from)) {
    const $subStart = findSubOnNumberLine($from)
    if (example.childCount > 2 || !isOnEdgeLine(view, $subStart, 'last')) return false
  } else if (blockIndex < example.childCount - 1 || !view.endOfTextblock('down')) {
    return false
  }
  return insertParagraphAtEnd(state, dispatch)
}

/*
 * 번호와 첫 하위 예문이 한 줄에 놓여도 문서에서는 빈 예문의 글과 하위 예문이 따로 있어서, 브라우저는 그 줄을
 * 두 줄로 센다. 화면에 보이는 대로 움직이도록, 한 줄을 더 세는 곳에서는 커서를 미리 옮겨 둔다.
 * 나머지는 브라우저의 기본 동작에 맡긴다. 그래야 커서의 가로 자리와 화면 넘기기가 다른 줄에서와 같다.
 */

/** ↑와 Shift+↑ */
export const moveUpAcrossNumberLine = (extend: boolean): Command => (state, _dispatch, view) => {
  const { $head, $from } = state.selection
  const $cursor = extend ? $head : $from
  const place = findPlaceInExample($cursor)
  if (view && place?.blockIndex === 1 && hasSubOnNumberLine(place.example)) {
    if (isOnEdgeLine(view, $cursor, 'first')) moveDomCursor(extend, 'backward', 'line')
  }
  return false
}

/** ↓와 Shift+↓ */
export const moveDownAcrossNumberLine = (extend: boolean): Command => (state, _dispatch, view) => {
  if (!view) return false
  const { $head, $to } = state.selection
  let $cursor = extend ? $head : $to
  if (isBeforeSubOnNumberLine($cursor)) {
    moveDomCursor(extend, 'forward', 'line')
    $cursor = findSubOnNumberLine($cursor)
  }
  if (isAboveNumberLine($cursor) && isOnEdgeLine(view, $cursor, 'last')) {
    moveDomCursor(extend, 'forward', 'line')
  }
  return false
}

/** End와 Shift+End: 번호 바로 뒤에서도 그 줄의 끝으로 간다. */
export const moveToEndOfNumberLine = (extend: boolean): Command => (state, _dispatch, view) => {
  const { $head, $to } = state.selection
  if (view && isBeforeSubOnNumberLine(extend ? $head : $to)) {
    moveDomCursor(extend, 'forward', 'character')
  }
  return false
}

/** 커서가 첫 하위 예문과 한 줄에 놓인 빈 예문의 글에 있는지 본다. */
function isBeforeSubOnNumberLine($pos: ResolvedPos): boolean {
  const place = findPlaceInExample($pos)
  return place?.blockIndex === 0 && hasSubOnNumberLine(place.example)
}

/** 번호 바로 뒤의 커서와 한 줄에 놓인 하위 예문의 맨 앞 */
function findSubOnNumberLine($textPos: ResolvedPos): ResolvedPos {
  return $textPos.doc.resolve($textPos.after() + 1)
}

/** 바로 아래의 블록이 번호와 첫 하위 예문을 한 줄에 둔 예문인지 본다. */
function isAboveNumberLine($pos: ResolvedPos): boolean {
  if ($pos.depth === 0) return false
  const isLastPart = $pos.depth === 1 || $pos.index(1) === $pos.node(1).childCount - 1
  const below = $pos.doc.nodeAt($pos.after(1))
  return isLastPart && below !== null && isExample(below) && hasSubOnNumberLine(below)
}

/** 커서가 그 글의 첫 줄이나 마지막 줄에 있는지 본다. */
function isOnEdgeLine(view: EditorView, $pos: ResolvedPos, edge: 'first' | 'last'): boolean {
  const cursor = view.coordsAtPos($pos.pos)
  const { top } = view.coordsAtPos(edge === 'first' ? $pos.start() : $pos.end())
  return Math.abs(cursor.top - top) < (cursor.bottom - cursor.top) / 2
}

function moveDomCursor(
  extend: boolean,
  direction: 'forward' | 'backward',
  unit: 'line' | 'character',
) {
  document.getSelection()?.modify(extend ? 'extend' : 'move', direction, unit)
}
