import { MAX_PANEL_WIDTH, MIN_PANEL_WIDTH } from '../storage/bibliographyPanelChoice'
import { chooseWidth, layOutPanel } from './bibliographyPanelLayout'

/** 화살표 키를 한 번 누를 때 바뀌는 너비(px) */
const KEY_STEP = 10

interface PlacementOptions {
  /** 고른 너비(px). 고른 적이 없으면 null이다. */
  chosenWidth: number | null
  /** 너비를 고르거나 기본 너비로 되돌릴 때(null) 부른다. 끄는 동안에는 부르지 않고 손을 뗀 다음에 부른다. */
  onChooseWidth: (width: number | null) => void
}

export interface BibliographyPanelPlacement {
  /** 패널을 열거나 닫은 다음에 본문의 자리를 맞춘다. */
  update: () => void
}

/**
 * 패널의 왼쪽 가장자리에 너비를 바꾸는 자리를 만들고, 패널의 너비와 본문의 자리를 맞춘다 (SPEC F17).
 * 본문은 폭을 바꾸지 않고 통째로 옮기므로 줄이 접히는 자리와 줄 번호가 그대로다.
 */
export function placeBibliographyPanel(
  panel: HTMLElement,
  text: HTMLElement,
  { chosenWidth, onChooseWidth }: PlacementOptions,
): BibliographyPanelPlacement {
  const handle = document.createElement('div')
  handle.className = 'panel-resizer'
  handle.tabIndex = 0
  handle.title = '끌어서 너비 바꾸기. 두 번 누르면 처음 너비로 돌아갑니다.'
  handle.setAttribute('role', 'separator')
  handle.setAttribute('aria-orientation', 'vertical')
  handle.setAttribute('aria-label', '참고문헌 패널의 너비')
  handle.setAttribute('aria-valuemin', `${MIN_PANEL_WIDTH}`)
  handle.setAttribute('aria-valuemax', `${MAX_PANEL_WIDTH}`)
  panel.prepend(handle)

  const root = document.documentElement
  // 세로 스크롤 막대를 뺀 폭이다. 화면을 확대하면 정수가 아닐 수 있다.
  const getWindowWidth = () => root.getBoundingClientRect().width
  const getLayout = () => layOutPanel(getWindowWidth(), chosenWidth)

  const update = () => {
    const { panelWidth, textShift } = getLayout()
    const width = Math.round(panelWidth)
    panel.style.width = `${panelWidth}px`
    text.style.setProperty('--shift', `${panel.hidden ? 0 : textShift}px`)
    handle.setAttribute('aria-valuenow', `${width}`)
    handle.setAttribute('aria-valuetext', `${width}픽셀`)
  }

  const resizeTo = (width: number) => {
    chosenWidth = chooseWidth(width, getWindowWidth(), chosenWidth)
    update()
  }

  /** 끌기 시작한 마우스의 자리와 그때의 너비. 끌고 있지 않으면 null이다. */
  let drag: { x: number; width: number; chosenWidth: number | null } | null = null

  const endDrag = () => {
    if (!drag) return
    const isChanged = chosenWidth !== drag.chosenWidth
    drag = null
    handle.classList.remove('resizing')
    if (isChanged) onChooseWidth(chosenWidth)
  }

  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    // 마우스가 가장자리나 창을 벗어나도 움직임과 손을 뗀 것을 여기서 받는다.
    handle.setPointerCapture(event.pointerId)
    handle.classList.add('resizing')
    drag = { x: event.clientX, width: getLayout().panelWidth, chosenWidth }
  })
  handle.addEventListener('pointermove', (event) => {
    if (!drag) return
    const width = drag.width + drag.x - event.clientX
    // 창이 좁아서 고른 너비가 다 보이지 않으면, 끌었다가 제자리로 돌아왔을 때 처음에 고른 너비로 돌아간다.
    chosenWidth = drag.chosenWidth
    if (event.clientX === drag.x) update()
    else resizeTo(width)
  })
  // 손을 떼거나 브라우저가 끌기를 멈추면 온다.
  handle.addEventListener('lostpointercapture', endDrag)
  // 쓰던 칸의 초점과 본문에서 고른 글을 그대로 둔다.
  handle.addEventListener('mousedown', (event) => event.preventDefault())
  handle.addEventListener('dblclick', () => {
    chosenWidth = null
    update()
    onChooseWidth(null)
  })
  handle.addEventListener('keydown', (event) => {
    const direction = { ArrowLeft: 1, ArrowRight: -1 }[event.key]
    // Alt+←는 브라우저의 뒤로 가기다.
    if (!direction || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    const previous = chosenWidth
    resizeTo(getLayout().panelWidth + direction * KEY_STEP)
    if (chosenWidth !== previous) onChooseWidth(chosenWidth)
  })

  // 커서 옆에 뜬 목록도 창의 크기가 바뀌면 자리를 다시 잡는다. 그보다 먼저 본문을 옮긴다.
  window.addEventListener('resize', update, { capture: true })
  // 글이 길어져 세로 스크롤 막대가 생길 때처럼 창의 크기는 그대로이고 폭만 달라지는 것도 안다.
  new ResizeObserver(update).observe(root)
  update()

  return { update }
}
