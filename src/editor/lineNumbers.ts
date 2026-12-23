import type { Editor } from '@tiptap/core'
import { getCitableSources } from './citationDisplay'
import { getNumbering } from './exampleNumbering'
import { findLineCenters } from './lineCenters'

/** 글이 들어가는 요소. 본문, 예문의 글, 하위 예문이 문서 순서대로 나온다. */
const TEXT_BLOCKS = 'p, [data-type="example-text"], .sub-example-content'

export interface LineNumbers {
  setShown: (isShown: boolean) => void
}

/**
 * 화면에 보이는 줄마다 왼쪽 여백에 번호를 보여 준다. 꺼져 있는 동안에는 줄을 세지 않는다.
 * 번호는 편집 영역 위에 겹친 다른 요소에 그리므로 문서, 선택, 복사한 글, 실행 취소 기록에 들어가지 않는다.
 */
export function createLineNumbers(editor: Editor, isShown: boolean): LineNumbers {
  const { dom } = editor.view
  const layer = document.createElement('div')
  layer.className = 'line-numbers'
  layer.setAttribute('aria-hidden', 'true')

  const readLines = createLineReader(dom)
  /** 줄마다 세로 가운데의 자리. 편집 영역의 맨 위에서 잰다. */
  let lines: readonly number[] = []
  let frame: number | undefined
  let numbering = getNumbering(editor.state)
  let citable = getCitableSources(editor.state)

  // 긴 문서에서 글을 쓸 때마다 번호 수천 개를 옮기면 느리다. 보이는 곳과 그 위아래로 화면 하나만큼만 그린다.
  const draw = () => {
    const screenTop = -layer.getBoundingClientRect().top
    const from = screenTop - window.innerHeight
    const to = screenTop + 2 * window.innerHeight
    let count = 0
    lines.forEach((center, index) => {
      if (center < from || center > to) return
      if (count === layer.childElementCount) layer.append(document.createElement('div'))
      const number = layer.children[count] as HTMLElement
      number.dataset.line = `${index + 1}`
      number.style.top = `${center}px`
      count++
    })
    while (layer.childElementCount > count) layer.lastElementChild!.remove()
  }
  const update = () => {
    lines = readLines()
    draw()
  }
  // 한 번에 여러 번 고쳐도 화면을 그리기 직전에 한 번만 센다.
  const requestUpdate = () => {
    frame ??= requestAnimationFrame(() => {
      frame = undefined
      update()
    })
  }
  // 글, 예문의 자리, 표기 설정이 바뀌면 번호와 기호도 새로 계산된다. 커서만 옮긴 것은 세지 않는다.
  // 문헌만 바뀌면 번호는 그대로지만, 인용의 글자가 달라져서 줄이 달라질 수 있다.
  const onTransaction = () => {
    const nextNumbering = getNumbering(editor.state)
    const nextCitable = getCitableSources(editor.state)
    if (nextNumbering === numbering && nextCitable === citable) return
    numbering = nextNumbering
    citable = nextCitable
    requestUpdate()
  }
  // 창의 폭이나 글꼴이 바뀌어 줄이 달라지면 편집 영역의 크기도 달라진다. 처음 켤 때도 여기서 센다.
  const observer = new ResizeObserver(update)

  const start = () => {
    dom.after(layer)
    observer.observe(dom)
    editor.on('transaction', onTransaction)
    window.addEventListener('scroll', draw, { passive: true })
    window.addEventListener('resize', requestUpdate)
  }
  const stop = () => {
    layer.remove()
    observer.disconnect()
    editor.off('transaction', onTransaction)
    window.removeEventListener('scroll', draw)
    window.removeEventListener('resize', requestUpdate)
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
  }
  if (isShown) start()
  editor.on('destroy', stop)

  return {
    setShown: (next) => {
      stop()
      if (next) start()
    },
  }
}

/** 편집 영역의 줄마다 세로 가운데의 자리를 읽는 함수를 만든다. */
function createLineReader(dom: HTMLElement): () => number[] {
  // 글이 들어가는 요소의 높이가 그대로이면 줄의 수와 자리도 그대로다. 높이가 달라진 것만 다시 잰다.
  const known = new WeakMap<Element, { height: number; centers: readonly number[] }>()
  const range = document.createRange()

  return () => {
    const origin = dom.getBoundingClientRect().top
    const lines: number[] = []
    for (const block of dom.querySelectorAll(TEXT_BLOCKS)) {
      const { top, height } = block.getBoundingClientRect()
      // 글이 비어 있어 첫 하위 예문과 한 줄에 놓인 예문의 글이다. 줄은 그 하위 예문에서 센다.
      if (height === 0) continue
      let measured = known.get(block)
      if (measured?.height !== height) {
        range.selectNodeContents(block)
        const centers = findLineCenters(range.getClientRects()).map((center) => center - top)
        measured = { height, centers }
        known.set(block, measured)
      }
      for (const center of measured.centers) lines.push(top - origin + center)
    }
    return lines
  }
}
