import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TestEditor } from './testEditor'

// jsdom은 화면 배치를 계산하지 않으므로 파일 줄과 도구 모음의 높이를 정해 준다.
let topBar: HTMLElement
let test: TestEditor

beforeEach(() => {
  topBar = document.createElement('header')
  topBar.id = 'top-bar'
  document.body.append(topBar)
})

afterEach(() => {
  window.dispatchEvent(new MouseEvent('mouseup'))
  test.destroy()
  topBar.remove()
  vi.restoreAllMocks()
})

function setHeight(height: number) {
  Object.defineProperty(topBar, 'offsetHeight', { value: height, configurable: true })
}

describe('도구 모음의 높이', () => {
  it('커서를 따라 화면을 넘길 때, 창의 폭이 바뀌어 두 줄이 된 도구 모음에도 가리지 않게 한다', () => {
    test = new TestEditor('문단|')
    const { view } = test.editor
    const top = (name: 'scrollThreshold' | 'scrollMargin') => {
      const value = view.someProp(name)
      return typeof value === 'object' ? value.top : value
    }
    for (const height of [96, 132]) {
      setHeight(height)
      expect(top('scrollThreshold')).toBe(height + 8)
      expect(top('scrollMargin')).toBe(height + 16)
    }
  })

  it.each([
    [96, 150, false],
    [132, 150, true],
  ])('높이가 %d이면 예문을 %d까지 끌었을 때 화면이 넘어가는지는 %s이다', async (height, y, scrolls) => {
    setHeight(height)
    test = new TestEditor('(1) 하나|', '(2) 둘')
    document.elementFromPoint = () => document.body
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
    const mouse = (type: string, clientY: number, target: EventTarget) =>
      target.dispatchEvent(
        new MouseEvent(type, { bubbles: true, cancelable: true, buttons: 1, clientX: 10, clientY }),
      )
    mouse('mousedown', 400, test.marker('(2)'))
    mouse('mousemove', y, document.body)
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
    expect(scrollBy.mock.calls.length > 0).toBe(scrolls)
  })
})
