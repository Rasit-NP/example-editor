import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  placeBibliographyPanel,
  type BibliographyPanelPlacement,
} from './bibliographyPanelPlacement'

let windowWidth: number
let panel: HTMLElement
let text: HTMLElement
let placement: BibliographyPanelPlacement
const onChooseWidth = vi.fn()

beforeEach(() => {
  windowWidth = 1280
  // jsdom은 화면의 크기를 계산하지 않는다.
  vi.spyOn(document.documentElement, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, 0, windowWidth, 900),
  )
  panel = document.createElement('aside')
  text = document.createElement('main')
  document.body.append(text, panel)
})

afterEach(() => {
  vi.restoreAllMocks()
  onChooseWidth.mockReset()
  document.body.replaceChildren()
})

function place(chosenWidth: number | null) {
  placement = placeBibliographyPanel(panel, text, { chosenWidth, onChooseWidth })
  // jsdom에는 포인터를 붙잡는 기능이 없다.
  handle().setPointerCapture = () => {}
}

const handle = () => panel.querySelector<HTMLElement>('[role="separator"]')!
const width = () => panel.style.width
const shift = () => text.style.getPropertyValue('--shift')

function resizeWindow(next: number) {
  windowWidth = next
  window.dispatchEvent(new Event('resize'))
}

function point(type: string, clientX: number, button = 0) {
  handle().dispatchEvent(new PointerEvent(type, { clientX, button, bubbles: true }))
}

function press(key: string, options: KeyboardEventInit = {}): boolean {
  const init = { key, bubbles: true, cancelable: true, ...options }
  return !handle().dispatchEvent(new KeyboardEvent('keydown', init))
}

describe('자리', () => {
  it('열려 있을 때만 본문이 비켜난다', () => {
    panel.hidden = true
    place(null)
    expect(shift()).toBe('0px')
    panel.hidden = false
    placement.update()
    expect([width(), shift()]).toEqual(['320px', '104px'])
    panel.hidden = true
    placement.update()
    expect(shift()).toBe('0px')
  })

  it('창을 좁혔다가 넓히면 고른 너비로 돌아오고 기록은 바꾸지 않는다', () => {
    place(560)
    resizeWindow(500)
    expect([width(), shift()]).toEqual(['476px', '0px'])
    resizeWindow(1280)
    expect([width(), shift()]).toEqual(['560px', '240px'])
    expect(onChooseWidth).not.toHaveBeenCalled()
  })
})

describe('끌기', () => {
  it('끄는 동안 너비와 본문의 자리가 따라오고, 손을 뗀 다음에 한 번 알린다', () => {
    place(null)
    point('pointerdown', 948)
    point('pointermove', 928)
    expect([width(), shift()]).toEqual(['340px', '124px'])
    point('pointermove', 898)
    expect([width(), shift()]).toEqual(['370px', '154px'])
    expect(onChooseWidth).not.toHaveBeenCalled()
    point('lostpointercapture', 898)
    expect(onChooseWidth.mock.calls).toEqual([[370]])
    point('pointermove', 700)
    expect(width()).toBe('370px')
  })

  it('누르기만 하거나 제자리로 돌아오거나 다른 단추로 누르면 고른 것으로 보지 않는다', () => {
    place(null)
    point('pointerdown', 948)
    point('lostpointercapture', 948)
    point('pointerdown', 948)
    point('pointermove', 900)
    point('pointermove', 948)
    point('lostpointercapture', 948)
    point('pointerdown', 948, 2)
    point('pointermove', 900)
    expect(width()).toBe('320px')
    expect(onChooseWidth).not.toHaveBeenCalled()
  })

  it('누를 때 초점과 선택을 옮기지 않는다', () => {
    place(null)
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    handle().dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it('두 번 누르면 기본 너비로 돌아가고 기록을 지우게 알린다', () => {
    place(500)
    handle().dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    expect(width()).toBe('320px')
    expect(onChooseWidth.mock.calls).toEqual([[null]])
  })
})

describe('키보드', () => {
  it('←로 넓히고 →로 좁히며, 이름과 너비의 범위를 알린다', () => {
    place(null)
    expect(handle().tabIndex).toBe(0)
    expect(handle().getAttribute('aria-label')).toBe('참고문헌 패널의 너비')
    expect(press('ArrowLeft')).toBe(true)
    expect(handle().getAttribute('aria-valuenow')).toBe('330')
    expect(press('ArrowRight')).toBe(true)
    expect(press('ArrowRight')).toBe(true)
    expect(handle().getAttribute('aria-valuenow')).toBe('310')
    expect(onChooseWidth.mock.calls).toEqual([[330], [320], [310]])
    expect(handle().getAttribute('aria-valuemin')).toBe('280')
    expect(handle().getAttribute('aria-valuemax')).toBe('560')
  })

  it('끝까지 간 다음에는 바뀌지 않고, 다른 키와 함께 누른 것은 쓰지 않는다', () => {
    place(560)
    press('ArrowLeft')
    expect(press('ArrowRight', { altKey: true })).toBe(false)
    expect(press('ArrowUp')).toBe(false)
    expect(width()).toBe('560px')
    expect(onChooseWidth).not.toHaveBeenCalled()
  })
})
