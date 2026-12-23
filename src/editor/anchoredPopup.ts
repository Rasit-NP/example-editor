/** 목록과 커서 줄 사이의 거리(px) */
const ANCHOR_GAP = 4
/** 목록과 화면 끝 사이에 남기는 거리(px) */
const SCREEN_MARGIN = 8

/** 커서의 화면 위치 */
export interface Anchor {
  left: number
  top: number
  bottom: number
}

interface AnchoredPopupOptions {
  /** 목록의 최대 높이(px) */
  maxHeight: number
  getAnchor: () => Anchor
  /** 목록 밖을 눌렀을 때 부른다. */
  onPressOutside: () => void
}

/** 커서 옆에 띄운 목록 */
export interface AnchoredPopup {
  /** 내용의 높이가 달라졌을 때 화면 안에 다시 놓는다. */
  place: () => void
  destroy: () => void
}

/** `dom`을 커서의 아래나 위에 화면을 벗어나지 않게 띄운다. */
export function showAnchoredPopup(
  dom: HTMLElement,
  { maxHeight, getAnchor, onPressOutside }: AnchoredPopupOptions,
): AnchoredPopup {
  const listeners = new AbortController()

  const place = () => {
    const anchor = getAnchor()
    const { clientWidth: width, clientHeight: height } = document.documentElement
    // 화면을 넘겨서 커서가 보이지 않게 되어도 목록은 화면 안에 남긴다.
    const top = clamp(anchor.top, 0, height)
    const bottom = clamp(anchor.bottom, 0, height)
    const roomAbove = top - ANCHOR_GAP - SCREEN_MARGIN
    const roomBelow = height - bottom - ANCHOR_GAP - SCREEN_MARGIN
    const above = roomBelow < maxHeight && roomAbove > roomBelow

    dom.style.maxHeight = `${Math.min(above ? roomAbove : roomBelow, maxHeight)}px`
    dom.style.top = above ? 'auto' : `${bottom + ANCHOR_GAP}px`
    dom.style.bottom = above ? `${height - top + ANCHOR_GAP}px` : 'auto'
    const rightmost = width - SCREEN_MARGIN - dom.offsetWidth
    dom.style.left = `${Math.max(Math.min(anchor.left, rightmost), SCREEN_MARGIN)}px`
  }

  const listenOutside = <Type extends keyof WindowEventMap>(type: Type, handle: () => void) => {
    const handleOutside = (event: WindowEventMap[Type]) => {
      if (!(event.target instanceof Node && dom.contains(event.target))) handle()
    }
    window.addEventListener(type, handleOutside, { capture: true, signal: listeners.signal })
  }
  listenOutside('mousedown', onPressOutside)
  listenOutside('scroll', place)
  listenOutside('resize', place)

  document.body.append(dom)
  place()

  return {
    place,
    destroy: () => {
      listeners.abort()
      dom.remove()
    },
  }
}

/** 목록을 스크롤해서 `row`를 보이게 한다. `center`면 앞뒤의 항목도 함께 보이게 가운데에 둔다. */
export function revealRow(list: HTMLElement, row: HTMLElement, align: 'center' | 'nearest') {
  const above = row.offsetTop
  const below = above + row.offsetHeight - list.clientHeight
  if (align === 'center') list.scrollTop = (above + below) / 2
  else if (list.scrollTop > above) list.scrollTop = above
  else if (list.scrollTop < below) list.scrollTop = below
}

/** 이 자판의 단축키인지 본다. 한글 입력 상태나 조합 중에는 `key`가 달라지므로 자판의 위치도 본다. */
export function isCtrlK(event: KeyboardEvent, withShift: boolean): boolean {
  const isK = event.code === 'KeyK' || event.key.toLowerCase() === 'k'
  return (
    isK && event.ctrlKey && !event.altKey && !event.metaKey && event.shiftKey === withShift
  )
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}
