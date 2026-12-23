import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { isExample } from './exampleCommands'
import { canMoveNode, moveNode } from './exampleMove'
import { ExampleSelection } from './exampleSelection'
import { getTopBarHeight } from './topBar'

/** 누른 자리에서 이만큼(px) 움직여야 끌기로 본다. */
const DRAG_DISTANCE = 4
/** 파일 줄과 도구 모음의 아래나 화면의 맨 아래에서 이 거리(px) 안으로 끌면 화면이 넘어간다. */
const SCROLL_EDGE = 40
/** 화면을 넘기는 가장 빠른 속도(px/초) */
const MAX_SCROLL_SPEED = 900

interface Point {
  x: number
  y: number
}

/** 끄는 것이 놓일 자리와, 그 자리를 표시할 선의 화면 위치 */
interface Gap {
  pos: number
  left: number
  top: number
  width: number
}

/**
 * 번호나 기호를 누르면 예문이나 하위 예문을 끌기 시작한다. 끌지 않고 떼면 그것을 통째로 선택한다.
 * `pos`는 누른 예문이나 하위 예문의 위치다.
 *
 * 브라우저의 끌어 놓기 기능을 쓰지 않고 마우스 움직임을 직접 따라간다. 그래야 선택한 글을 끄는
 * 기본 동작과 섞이지 않고, 놓기 전까지 문서가 바뀌지 않는다.
 */
export function startDrag(view: EditorView, pos: number, event: MouseEvent) {
  // Shift를 누른 채 누르면 글을 이어서 선택하는 기본 동작에 맡긴다.
  if (event.button !== 0 || event.shiftKey || !view.editable) return
  const id: string | undefined = view.state.doc.nodeAt(pos)?.attrs.id
  if (!id) return

  // 글을 선택하거나, 선택되어 있던 글을 끄는 기본 동작을 막는다.
  event.preventDefault()
  // 조합 중이던 글자를 문서에 확정한다. 문서에 반영된 뒤인 다음 마우스 동작부터 편집기를 바꾼다.
  if (view.composing) view.dom.blur()

  const start: Point = { x: event.clientX, y: event.clientY }
  let pointer = start
  let phase: 'pressed' | 'dragging' | 'cancelled' = 'pressed'
  let line: HTMLElement | null = null
  let scrollFrame = 0
  const listeners = new AbortController()

  const showGap = () => {
    if (!line) return
    const gap = findGap(view, id, pointer)
    line.hidden = !gap
    if (!gap) return
    line.style.left = `${gap.left}px`
    line.style.top = `${gap.top}px`
    line.style.width = `${gap.width}px`
  }

  const scrollNearEdge = (previous: number) => {
    scrollFrame = requestAnimationFrame((now) => {
      const speed = scrollSpeed(pointer.y)
      if (speed !== 0) window.scrollBy(0, (speed * (now - previous)) / 1000)
      scrollNearEdge(now)
    })
  }

  const beginDrag = () => {
    phase = 'dragging'
    // 커서를 끄는 것 안에 두어, 놓은 뒤와 실행 취소한 뒤에 화면이 엉뚱한 곳으로 넘어가지 않게 한다.
    placeCursor(view, id)
    line = document.createElement('div')
    line.className = 'drop-line'
    document.body.append(line)
    document.documentElement.classList.add('dragging-example')
    scrollNearEdge(performance.now())
  }

  const stopDragging = () => {
    cancelAnimationFrame(scrollFrame)
    line?.remove()
    line = null
    document.documentElement.classList.remove('dragging-example')
  }

  /** 끌기를 그만둔다. 단추를 뗄 때까지는 이벤트를 계속 받아서 이어지는 클릭을 막는다. */
  const cancel = () => {
    if (phase !== 'dragging') return
    phase = 'cancelled'
    stopDragging()
  }

  const finish = () => {
    stopDragging()
    listeners.abort()
  }

  const listen = <Type extends keyof WindowEventMap>(
    type: Type,
    handle: (event: WindowEventMap[Type]) => void,
  ) => {
    const handleWhileAlive = (event: WindowEventMap[Type]) => {
      if (view.isDestroyed) finish()
      else handle(event)
    }
    window.addEventListener(type, handleWhileAlive, { capture: true, signal: listeners.signal })
  }

  listen('mousemove', (event) => {
    // 창 밖에서 단추를 떼면 mouseup이 오지 않을 수 있다.
    if ((event.buttons & 1) === 0) {
      finish()
      return
    }
    pointer = { x: event.clientX, y: event.clientY }
    const distance = Math.hypot(pointer.x - start.x, pointer.y - start.y)
    if (phase === 'pressed' && distance >= DRAG_DISTANCE) beginDrag()
    if (phase === 'dragging') showGap()
  })

  listen('scroll', showGap)

  listen('keydown', (event) => {
    if (event.key !== 'Escape' || phase !== 'dragging') return
    event.preventDefault()
    event.stopPropagation()
    cancel()
  })

  listen('blur', (event) => {
    // 화면 안의 요소가 초점을 잃은 것은 넘기고, 창이 초점을 잃으면 그만둔다.
    if (!(event.target instanceof Node)) cancel()
  })

  listen('mouseup', (event) => {
    if (event.button !== 0) return
    pointer = { x: event.clientX, y: event.clientY }
    const endedPhase = phase
    finish()
    if (endedPhase === 'pressed') select(view, id)
    else swallowClick()
    if (endedPhase === 'dragging') drop(view, id, pointer)
    view.focus()
  })
}

function drop(view: EditorView, id: string, point: Point) {
  const source = findById(view.state.doc, id)
  const gap = findGap(view, id, point)
  const tr = source && gap && moveNode(view.state, source.pos, gap.pos)
  if (tr) view.dispatch(tr.scrollIntoView())
}

/** 예문이나 하위 예문을 통째로 선택한다. */
function select(view: EditorView, id: string) {
  const { doc, tr } = view.state
  const source = findById(doc, id)
  if (source) view.dispatch(tr.setSelection(ExampleSelection.create(doc, source.pos)))
}

/** 예문이나 하위 예문의 맨 앞에 커서를 둔다. 이미 그 안에 있는 커서와 선택은 그대로 둔다. */
function placeCursor(view: EditorView, id: string) {
  const { doc, selection, tr } = view.state
  const source = findById(doc, id)
  if (!source) return
  const { node, pos } = source
  if (selection.from >= pos && selection.to <= pos + node.nodeSize) return
  const textStart = pos + (node.isTextblock ? 1 : 2)
  view.dispatch(tr.setSelection(TextSelection.create(doc, textStart)))
}

/**
 * 끌기가 끝날 때 뒤따르는 클릭을 한 번 막는다.
 * 그대로 두면 빈 곳에 놓았을 때 그 자리를 누른 것으로 보고 문단을 만든다.
 */
function swallowClick() {
  const listener = new AbortController()
  const swallow = (event: MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
  }
  window.addEventListener('click', swallow, { capture: true, signal: listener.signal })
  setTimeout(() => listener.abort())
}

/** 화면의 위아래 끝에 가까울수록 빠르게 넘긴다. */
function scrollSpeed(y: number): number {
  const topEdge = getTopBarHeight() + SCROLL_EDGE
  const above = topEdge - y
  const below = y - (window.innerHeight - SCROLL_EDGE)
  if (above > 0) return -MAX_SCROLL_SPEED * Math.min(above / topEdge, 1)
  if (below > 0) return MAX_SCROLL_SPEED * Math.min(below / SCROLL_EDGE, 1)
  return 0
}

/** 끄는 동안 문서가 바뀌어도 되도록 위치가 아니라 id로 찾는다. */
function findById(
  doc: ProseMirrorNode,
  id: string,
): { node: ProseMirrorNode; pos: number } | null {
  let found: { node: ProseMirrorNode; pos: number } | null = null
  doc.descendants((node, pos) => {
    if (node.attrs.id === id) found = { node, pos }
    return found === null && !node.isTextblock
  })
  return found
}

/** 포인터가 있는 곳에 놓으면 들어갈 자리를 찾는다. 놓을 수 없거나 제자리면 null이다. */
function findGap(view: EditorView, id: string, { x, y }: Point): Gap | null {
  const { doc } = view.state
  const source = findById(doc, id)
  // 도구 모음에 가려진 곳도 편집기 밖으로 본다.
  if (!source || !view.dom.contains(document.elementFromPoint(x, y))) return null

  const blocks = measureChildren(view, doc, 0)
  if (isExample(source.node)) return findGapBetween(doc, source.pos, blocks, 0, y)

  const example = blocks.find(({ node, rect }) => isExample(node) && y >= rect.top && y <= rect.bottom)
  if (!example) return null
  const parts = measureChildren(view, example.node, example.pos + 1)
  // 첫 번째는 예문의 글이다. 그 위에 놓아도 바로 아래의 첫 자리로 본다.
  return findGapBetween(doc, source.pos, parts, 1, y)
}

interface MeasuredNode {
  node: ProseMirrorNode
  pos: number
  rect: DOMRect
}

function measureChildren(
  view: EditorView,
  parent: ProseMirrorNode,
  contentStart: number,
): MeasuredNode[] {
  const measured: MeasuredNode[] = []
  parent.forEach((node, offset) => {
    const pos = contentStart + offset
    const rect = (view.nodeDOM(pos) as HTMLElement).getBoundingClientRect()
    measured.push({ node, pos, rect })
  })
  return measured
}

/** 나란한 블록 사이에서 `y`에 가장 가까운 틈을 찾는다. `minIndex`번째 블록보다 앞에는 놓지 않는다. */
function findGapBetween(
  doc: ProseMirrorNode,
  from: number,
  siblings: MeasuredNode[],
  minIndex: number,
  y: number,
): Gap | null {
  const below = siblings.findIndex(({ rect }) => y < (rect.top + rect.bottom) / 2)
  const index = Math.max(below < 0 ? siblings.length : below, minIndex)
  const previous = siblings[index - 1]
  const next = siblings[index]
  const beside = next ?? previous
  if (!beside) return null

  const pos = next ? next.pos : beside.pos + beside.node.nodeSize
  if (!canMoveNode(doc, from, pos)) return null

  const previousBottom = previous?.rect.bottom ?? beside.rect.top
  const nextTop = next?.rect.top ?? beside.rect.bottom
  return {
    pos,
    left: beside.rect.left,
    top: (previousBottom + nextTop) / 2,
    width: beside.rect.width,
  }
}
