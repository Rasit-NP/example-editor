import { describe, expect, it } from 'vitest'
import { chooseWidth, layOutPanel } from './bibliographyPanelLayout'

/** 창의 끝과 패널, 패널과 본문 사이의 거리와 본문의 폭 */
const GAP = 12
const TEXT = 800

/** 본문의 왼쪽 끝과, 본문의 오른쪽 끝에서 패널까지의 거리 */
function measure(windowWidth: number, chosenWidth: number | null) {
  const { panelWidth, textShift } = layOutPanel(windowWidth, chosenWidth)
  const textWidth = Math.min(TEXT, windowWidth)
  const left = (windowWidth - textWidth) / 2 - textShift
  return { left, gap: windowWidth - GAP - panelWidth - (left + textWidth), panelWidth, textShift }
}

describe('패널의 너비', () => {
  it.each([
    [1920, 400],
    [1640, 396],
    [1440, 320],
    [500, 320],
  ])('고른 적이 없으면 폭 %i의 창에서 %i이다', (windowWidth, expected) => {
    expect(layOutPanel(windowWidth, null).panelWidth).toBe(expected)
  })

  it.each([280, 347, 560])('고른 너비 %i를 그대로 쓴다', (chosen) => {
    expect(layOutPanel(1280, chosen).panelWidth).toBe(chosen)
  })

  it('좁은 창에서는 양쪽에 12px을 남긴 만큼만 보인다', () => {
    expect(layOutPanel(500, 560).panelWidth).toBe(476)
    expect(layOutPanel(300, null).panelWidth).toBe(276)
    expect(layOutPanel(10, 280).panelWidth).toBe(0)
  })
})

describe('본문의 자리', () => {
  it('패널과 12px 이상 떨어져 있으면 가운데에 있다', () => {
    expect(layOutPanel(1920, null).textShift).toBe(0)
    expect(layOutPanel(1920, 536).textShift).toBe(0)
    expect(layOutPanel(1920, 537).textShift).toBe(1)
  })

  it.each([
    [1920, 560],
    [1440, null],
    [1440, 560],
    [1280, 280],
    [1280, null],
  ])('폭 %i의 창에서 너비가 %s이면 12px이 남을 만큼만 비켜난다', (windowWidth, chosen) => {
    const { left, gap, textShift } = measure(windowWidth, chosen)
    expect(textShift).toBeGreaterThan(0)
    expect(left).toBeGreaterThanOrEqual(0)
    expect(gap).toBe(GAP)
  })

  it.each([
    [1280, 560],
    [1024, 280],
    [1024, 560],
  ])('폭 %i의 창에서 너비가 %i이면 왼쪽 끝에서 멈추고 나머지는 겹친다', (windowWidth, chosen) => {
    const { left, gap } = measure(windowWidth, chosen)
    expect(left).toBe(0)
    expect(gap).toBeLessThan(GAP)
  })

  it.each([800, 500])('본문이 창을 채우는 폭 %i에서는 움직이지 않는다', (windowWidth) => {
    for (const chosen of [null, 280, 560]) expect(layOutPanel(windowWidth, chosen).textShift).toBe(0)
  })
})

describe('너비 고르기', () => {
  it('280과 560 사이의 정수로 맞춘다', () => {
    expect(chooseWidth(350.4, 1440, null)).toBe(350)
    expect(chooseWidth(-50, 1440, 400)).toBe(280)
    expect(chooseWidth(900, 1440, 400)).toBe(560)
  })

  it('좁은 창에서는 보이는 것보다 넓게 고르지 않는다', () => {
    expect(chooseWidth(520, 500, 400)).toBe(476)
    expect(chooseWidth(520, 500, null)).toBe(476)
  })

  it('창에 다 보이지 않는 너비를 더 넓히려고 하면 그대로 두고, 좁히면 보이는 것보다 좁아진다', () => {
    expect(chooseWidth(486, 500, 560)).toBe(560)
    expect(chooseWidth(466, 500, 560)).toBe(466)
    expect(chooseWidth(290, 300, null)).toBeNull()
  })
})
