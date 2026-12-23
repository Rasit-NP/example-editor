import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { putSource } from './bibliography'
import { createLineNumbers, type LineNumbers } from './lineNumbers'
import { TestEditor } from './testEditor'

/** jsdom은 화면 배치를 계산하지 않는다. 글 한 줄에 열 글자가 들어가고 줄 높이가 20px인 화면을 흉내 낸다. */
const LINE_HEIGHT = 20
const LINE_LENGTH = 10

let test: TestEditor
let lineNumbers: LineNumbers
let measured: number

beforeEach(() => {
  measured = 0
  const blocks = () => [
    ...test.dom.querySelectorAll('p, [data-type="example-text"], .sub-example-content'),
  ]
  const height = (block: Element) =>
    block.closest('.sub-on-number-line') && block.matches('[data-type="example-text"]')
      ? 0
      : Math.max(1, Math.ceil(block.textContent.length / LINE_LENGTH)) * LINE_HEIGHT
  const top = (block: Element) => {
    const all = blocks()
    return all.slice(0, all.indexOf(block)).reduce((sum, previous) => sum + height(previous), 0)
  }
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return blocks().includes(this) ? new DOMRect(0, top(this), 100, height(this)) : new DOMRect()
  })
  vi.spyOn(Range.prototype, 'getClientRects').mockImplementation(function (this: Range) {
    measured++
    const block = this.startContainer as Element
    const rows = Math.max(1, height(block) / LINE_HEIGHT)
    return Array.from(
      { length: rows },
      (_, row) => new DOMRect(0, top(block) + row * LINE_HEIGHT, 100, LINE_HEIGHT),
    ) as unknown as DOMRectList
  })
})

afterEach(() => {
  test.destroy()
  vi.restoreAllMocks()
})

async function open(...lines: string[]) {
  test = new TestEditor(...lines)
  lineNumbers = createLineNumbers(test.editor, true)
  // jsdom의 ResizeObserver는 처음 크기를 알리지 않는다.
  window.dispatchEvent(new Event('resize'))
  await nextFrame()
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
const layer = () => test.element.querySelector('.line-numbers')
/** 번호마다 `번호:세로 자리` */
const numbers = () =>
  [...layer()!.children].map((number) => {
    const { dataset, style } = number as HTMLElement
    return `${dataset.line}:${parseFloat(style.top)}`
  })

describe('줄 번호', () => {
  it('접힌 줄, 빈 줄, 예문, 하위 예문을 이어서 센다', async () => {
    await open('가'.repeat(25), '', '(1) 예문', '가. 하나')
    expect(numbers()).toEqual(['1:10', '2:30', '3:50', '4:70', '5:90', '6:110'])
  })

  it('번호와 첫 하위 예문이 한 줄에 있으면 한 줄로 센다', async () => {
    await open('(1) ', '가. 하나', '나. 둘')
    expect(numbers()).toEqual(['1:10', '2:30'])
  })

  it('글을 고치거나 실행 취소하면 다시 세고, 높이가 바뀐 글만 다시 잰다', async () => {
    await open('문단|', '(1) 예문', '가. 하나')
    expect(numbers()).toHaveLength(3)
    measured = 0
    test.editor.view.dispatch(test.editor.state.tr.insertText('가'.repeat(12)))
    await nextFrame()
    expect(numbers()).toHaveLength(4)
    expect(measured).toBe(1)
    test.undo()
    await nextFrame()
    expect(numbers()).toHaveLength(3)
  })

  it('문헌을 고쳐 인용의 글이 길어지면 다시 센다', async () => {
    await open('|', '다음')
    const put = (name: string) => {
      const authors = [{ name, given: '' }]
      putSource(test.editor, { id: 'a', type: 'book', authors, year: '2010', title: '가' })
    }
    put('김')
    test.cite('a')
    await nextFrame()
    expect(numbers()).toEqual(['1:10', '2:30'])
    put('국립국어원 어문연구과')
    await nextFrame()
    expect(numbers()).toEqual(['1:10', '2:30', '3:50'])
    test.undo()
    await nextFrame()
    expect(numbers()).toHaveLength(2)
  })

  it('커서만 옮기면 다시 세지 않는다', async () => {
    await open('문단|', '다음')
    const read = vi.spyOn(test.dom, 'querySelectorAll')
    test.editor.commands.setTextSelection(1)
    await nextFrame()
    expect(read).not.toHaveBeenCalled()
  })

  it('보이는 곳 가까이의 번호만 그리고, 스크롤하면 바꾼다', async () => {
    await open(...Array.from({ length: 300 }, () => '문단'))
    expect(numbers().at(0)).toBe('1:10')
    expect(numbers().length).toBeLessThan(300)
    vi.spyOn(layer()!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -5000))
    window.dispatchEvent(new Event('scroll'))
    expect(numbers()).toContain('251:5010')
    expect(numbers()).not.toContain('1:10')
  })

  it('끄면 번호가 사라지고 줄을 세지 않으며, 다시 켤 수 있다', async () => {
    await open('문단|')
    lineNumbers.setShown(false)
    expect(layer()).toBeNull()
    const read = vi.spyOn(test.dom, 'querySelectorAll')
    test.type('글')
    window.dispatchEvent(new Event('resize'))
    await nextFrame()
    expect(read).not.toHaveBeenCalled()
    lineNumbers.setShown(true)
    test.type('글')
    await nextFrame()
    expect(numbers()).toEqual(['1:10'])
  })

  it('켜고 꺼도 문서, 실행 취소 기록, 복사한 글이 바뀌지 않는다', async () => {
    await open('|문단|', '(1) 예문')
    const { state } = test.editor
    const shown = test.copy()
    lineNumbers.setShown(false)
    expect(test.editor.state).toBe(state)
    const hidden = test.copy()
    for (const type of ['text/plain', 'text/html']) {
      expect(hidden.getData(type)).toBe(shown.getData(type))
    }
    expect(shown.getData('text/plain')).toBe('문단')
  })
})
