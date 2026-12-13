import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { expectMove, expectNoChange } from './moveAssertions'
import { TestEditor } from './testEditor'

// jsdom은 화면 배치를 계산하지 않으므로, 글 한 줄마다 높이를 주어 위에서부터 쌓은 것으로 본다.
const TOP = 100
const LINE = 20
/** 일반 문단이나 예문 사이의 여백 */
const MARGIN = 10
const WIDTH = 800

let test: TestEditor

function open(...lines: string[]) {
  test = new TestEditor(...lines)
}

/** 예문의 글과 하위 예문, 일반 문단의 화면 요소를 위에서부터 늘어놓는다. */
function lineElements(): HTMLElement[] {
  return [...test.dom.querySelectorAll<HTMLElement>('p, [data-type="example-text"], .sub-example')]
}

/** 첫 하위 예문과 한 줄에 놓인 빈 예문의 글은 높이가 없다. */
function heightOf(element: Element): number {
  return element.matches('.sub-on-number-line [data-type="example-text"]') ? 0 : LINE
}

/** `index`번째 줄의 위쪽 끝. 줄이 끝난 뒤에는 마지막 줄의 아래쪽 끝이다. */
function topOfLine(index: number): number {
  let top = TOP
  let previousBlock: Element | null = null
  for (const [i, element] of lineElements().entries()) {
    const block = element.closest('.example') ?? element
    if (previousBlock && block !== previousBlock) top += MARGIN
    previousBlock = block
    if (i === index) return top
    top += heightOf(element)
  }
  return top
}

function measure(element: Element): DOMRect {
  const lines = lineElements()
  if (element === test.dom) return new DOMRect(0, 0, WIDTH, topOfLine(lines.length) + 100)
  const inside = lines.flatMap((line, index) => (element.contains(line) ? [index] : []))
  const [first] = inside
  const last = inside.at(-1)
  if (first === undefined || last === undefined) return new DOMRect()
  const top = topOfLine(first)
  return new DOMRect(0, top, WIDTH, topOfLine(last) + heightOf(lines[last]!) - top)
}

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return measure(this)
  })
  document.elementFromPoint = (x, y) => {
    const { right, bottom } = measure(test.dom)
    return x >= 0 && x < right && y >= 0 && y < bottom ? test.dom : document.body
  }
  vi.spyOn(window, 'scrollBy').mockImplementation(() => {})
})

afterEach(() => {
  mouse('mouseup', { buttons: 0 })
  test.destroy()
  vi.restoreAllMocks()
})

function mouse(type: string, options: MouseEventInit, target: Element = document.body): boolean {
  return !target.dispatchEvent(
    new MouseEvent(type, { bubbles: true, cancelable: true, buttons: 1, ...options }),
  )
}

/** `index`번째 줄의 위쪽 절반이나 아래쪽 절반의 높이 */
const upper = (index: number) => topOfLine(index) + LINE / 4
const lower = (index: number) => topOfLine(index) + (LINE * 3) / 4

const marker = (text: string, nth?: number) => test.marker(text, nth)

function press(element: Element, options: MouseEventInit = {}): boolean {
  return mouse('mousedown', { clientX: 10, clientY: TOP, ...options }, element)
}

function moveTo(y: number, x = 10) {
  mouse('mousemove', { clientX: x, clientY: y })
}

/** 단추를 떼고, 브라우저처럼 이어서 클릭 이벤트를 보낸다. */
function release(y: number, x = 10) {
  mouse('mouseup', { clientX: x, clientY: y, buttons: 0 })
  mouse('click', { clientX: x, clientY: y, buttons: 0 }, test.dom)
}

function drag(element: Element, y: number, x = 10) {
  press(element)
  // 첫 움직임으로 끌기가 시작된다.
  moveTo(TOP + 300, x)
  moveTo(y, x)
  release(y, x)
}

function dropLine(): HTMLElement | null {
  return document.querySelector('.drop-line')
}

describe('예문 번호 끌기', () => {
  it('예문 전체를 다른 예문의 앞으로 옮긴다', () => {
    open('(1) 하나', '(2) 예문', '가. 둘', '(3) 셋|')
    expectMove(
      test,
      () => drag(marker('(3)'), upper(0)),
      '(1) 셋|',
      '(2) 하나',
      '(3) 예문',
      '가. 둘',
    )
  })

  it('하위 예문이 있는 예문을 아래의 일반 문단 뒤로 옮긴다', () => {
    open('(1) 예문', '가. 하나|', '나. 둘', '문단', '(2) 셋')
    expectMove(
      test,
      () => drag(marker('(1)'), lower(3)),
      '문단',
      '(1) 예문',
      '가. 하나|',
      '나. 둘',
      '(2) 셋',
    )
  })

  it('마지막 블록 아래의 빈 곳에 놓으면 문서의 끝으로 가고 문단이 생기지 않는다', () => {
    open('(1) 하나|', '(2) 둘')
    expectMove(test, () => drag(marker('(1)'), topOfLine(2) + 50), '(1) 둘', '(2) 하나|')
  })

  it('다른 예문 위에 놓아도 그 안으로 들어가지 않는다', () => {
    open('(1) 하나|', '(2) 예문', '가. 둘', '나. 셋', '다. 넷')
    expectMove(
      test,
      () => drag(marker('(1)'), lower(3)),
      '(1) 예문',
      '가. 둘',
      '나. 셋',
      '다. 넷',
      '(2) 하나|',
    )
  })
})

describe('끌어 옮긴 뒤의 커서', () => {
  it('다른 곳에 있던 커서는 옮긴 글의 맨 앞으로 오고, 실행 취소해도 그 글에 남는다', () => {
    open('(1) 하나|', '(2) 예문', '가. 둘')
    drag(marker('가.'), lower(0))
    expect(test.lines()).toEqual(['(1) 하나', '가. |둘', '(2) 예문'])
    test.undo()
    expect(test.lines()).toEqual(['(1) 하나', '(2) 예문', '가. |둘'])
  })
})

describe('하위 예문 기호 끌기', () => {
  it('같은 예문 안에서 원하는 순서로 옮긴다', () => {
    open('(1) 예문', '가. 하나|', '나. 둘', '다. 셋', '라. 넷')
    expectMove(
      test,
      () => drag(marker('가.'), lower(3)),
      '(1) 예문',
      '가. 둘',
      '나. 셋',
      '다. 하나|',
      '라. 넷',
    )
  })

  it('(1)의 나를 (2)의 첫 하위 예문으로 옮긴다', () => {
    open('(1) ', '가. 하나', '나. 둘|', '다. 셋', '(2) ', '가. 넷')
    expectMove(
      test,
      () => drag(marker('나.'), upper(5)),
      '(1) ', '가. 하나',
      '나. 셋',
      '(2) ', '가. 둘|',
      '나. 넷',
    )
  })

  it('다른 예문의 가운데로 옮긴다', () => {
    open('(1) ', '가. 하나', '나. 둘', '(2) ', '가. 셋|', '나. 넷')
    expectMove(
      test,
      () => drag(marker('가.', 1), lower(1)),
      '(1) ', '가. 하나',
      '나. 셋|',
      '다. 둘',
      '(2) ', '가. 넷',
    )
  })

  it('하위 예문이 없는 예문의 글 위쪽에 놓아도 그 글 아래에 들어간다', () => {
    open('(1) 예문', '(2) ', '가. 하나', '나. 둘|')
    expectMove(
      test,
      () => drag(marker('나.'), upper(0)),
      '(1) 예문',
      '가. 둘|',
      '(2) ', '가. 하나',
    )
  })

  it('하나 남은 하위 예문을 옮기면 원래 예문은 빈 글의 번호 줄로 남는다', () => {
    open('(1) ', '가. 하나|', '(2) ', '가. 둘')
    expectMove(test, () => drag(marker('가.'), lower(3)), '(1) ', '(2) ', '가. 둘', '나. 하나|')
  })

  it('서식과 줄바꿈을 지킨다', () => {
    open('(1) ', '가. |하나/둘|', '나. 셋')
    test.editor.commands.toggleBold()
    test.editor.commands.toggleUnderline()
    expectMove(test, () => drag(marker('가.'), lower(2)), '(1) ', '가. 셋', '나. |하나/둘|')
    expect(test.editor.getHTML()).toContain('<strong><u>하나<br>둘</u></strong>')
  })
})

describe('옮기지 않는 끌기', () => {
  it.each([
    ['예문을 제자리의 앞에 놓기', '(2)', () => upper(1)],
    ['예문을 바로 앞 블록의 뒤에 놓기', '(2)', () => lower(0)],
    ['하위 예문을 제자리의 뒤에 놓기', '나.', () => lower(3)],
    ['하위 예문을 바로 앞 하위 예문의 뒤에 놓기', '나.', () => lower(2)],
    ['하위 예문을 일반 문단에 놓기', '나.', () => upper(4)],
    ['하위 예문을 문서 아래의 빈 곳에 놓기', '나.', () => topOfLine(6) + 50],
  ])('%s', (_name, text, y) => {
    open('(1) 하나', '(2) 예|문', '가. 둘', '나. 셋', '문단', '(3) 넷')
    const { doc } = test.editor.state
    drag(marker(text), y())
    expect(test.editor.state.doc.eq(doc)).toBe(true)
    expect(dropLine()).toBeNull()
  })

  it('편집기 밖에 놓으면 취소된다', () => {
    open('(1) 하나|', '(2) 둘')
    expectNoChange(test, () => drag(marker('(1)'), lower(1), WIDTH + 50))
  })

  it('Esc를 누르면 취소되고, 그 뒤에 단추를 떼도 바뀌지 않는다', () => {
    open('(1) 하나|', '(2) 둘')
    expectNoChange(test, () => {
      press(marker('(1)'))
      moveTo(lower(1))
      expect(dropLine()?.hidden).toBe(false)
      expect(test.press('Escape')).toBe(true)
      expect(dropLine()).toBeNull()
      moveTo(topOfLine(2) + 50)
      expect(dropLine()).toBeNull()
      release(topOfLine(2) + 50)
    })
  })

  it('창이 초점을 잃거나 단추를 뗀 것을 놓쳤으면 취소된다', () => {
    open('(1) 하나|', '(2) 둘')
    expectNoChange(test, () => {
      press(marker('(1)'))
      moveTo(lower(1))
      window.dispatchEvent(new FocusEvent('blur'))
      expect(dropLine()).toBeNull()
      release(lower(1))

      press(marker('(1)'))
      moveTo(lower(1))
      mouse('mousemove', { clientY: lower(1), buttons: 0 })
      expect(dropLine()).toBeNull()
      mouse('mouseup', { clientY: lower(1), buttons: 0 })
    })
  })

  it('누르기만 하면 옮기지 않고 누른 것을 통째로 선택한다', () => {
    open('(1) 하나|', '(2) 예문', '가. 둘')
    press(marker('가.'))
    release(TOP)
    expect(test.selected()).toBe('가.')
    press(marker('(2)'))
    release(TOP)
    expect(test.selected()).toBe('(2)')
    expect(test.lines()).toEqual(['(1) 하나', '(2) 예문', '가. 둘'])
  })

  it('통째로 선택한 것을 끌어도 선택이 따라가고, 실행 취소하면 함께 돌아온다', () => {
    open('(1) 하나|', '(2) 예문', '가. 둘')
    test.click('가.')
    drag(marker('가.'), lower(0))
    expect(test.lines()).toEqual(['(1) 하나', '가. 둘', '(2) 예문'])
    expect(test.selected()).toBe('가.')
    test.undo()
    expect(test.lines()).toEqual(['(1) 하나', '(2) 예문', '가. 둘'])
    expect(test.selected()).toBe('가.')
  })
})

describe('끄는 동안', () => {
  it('놓일 자리에 선을 보여 주고, 놓을 수 없는 자리와 제자리에서는 감춘다', () => {
    open('(1) 예문', '가. 하나|', '나. 둘', '문단', '(2) 셋')
    press(marker('가.'))
    moveTo(lower(2))
    expect(dropLine()?.hidden).toBe(false)
    expect(dropLine()?.style.top).toBe(`${topOfLine(2) + LINE}px`)
    moveTo(upper(1))
    expect(dropLine()?.hidden).toBe(true)
    moveTo(upper(3))
    expect(dropLine()?.hidden).toBe(true)
    moveTo(upper(4))
    expect(dropLine()?.hidden).toBe(false)
    expect(dropLine()?.style.top).toBe(`${topOfLine(4) + LINE}px`)
    release(upper(3))
    expect(dropLine()).toBeNull()
  })

  it('놓기 전에는 문서를 바꾸지 않는다', () => {
    open('(1) 하나|', '(2) 둘')
    expectNoChange(test, () => {
      press(marker('(1)'))
      moveTo(lower(1))
    })
  })

  it('선택한 글이 있어도 번호를 누르면 글을 끄는 기본 동작을 막는다', () => {
    open('(1) |하나', '(2) 둘|', '(3) 셋')
    expect(press(marker('(2)'))).toBe(true)
    moveTo(lower(2))
    release(lower(2))
    expect(test.lines().map((line) => line.replaceAll('|', ''))).toEqual([
      '(1) 하나',
      '(2) 셋',
      '(3) 둘',
    ])
  })

  it('번호가 아닌 글에서 시작한 마우스 동작은 끌기로 보지 않는다', () => {
    open('(1) 하나|', '(2) 둘')
    const { doc } = test.editor.state
    mouse('mousedown', { clientX: 10, clientY: TOP }, lineElements()[0])
    moveTo(lower(1))
    expect(dropLine()).toBeNull()
    mouse('mouseup', { clientX: 10, clientY: lower(1), buttons: 0 })
    expect(test.editor.state.doc.eq(doc)).toBe(true)
  })

  it('끄는 사이에 문서가 바뀌어도 끌던 예문을 옮긴다', () => {
    open('(1) 하나|', '(2) 둘', '(3) 셋')
    press(marker('(1)'))
    moveTo(lower(1))
    const { tr, schema } = test.editor.state
    test.editor.view.dispatch(tr.insert(0, schema.node('paragraph', null, schema.text('새 문단'))))
    release(lower(2))
    expect(test.lines()).toEqual(['새 문단', '(1) 둘', '(2) 하나|', '(3) 셋'])
  })

  it('편집기를 없애면 끌기도 끝난다', () => {
    open('(1) 하나|', '(2) 둘')
    press(marker('(1)'))
    moveTo(lower(1))
    expect(dropLine()).not.toBeNull()
    test.editor.destroy()
    mouse('mousemove', { clientY: TOP })
    expect(dropLine()).toBeNull()
  })

  it('한글을 조합하던 중에 끌어도 글자를 잃거나 겹치지 않는다', async () => {
    open('(1) 하나', '(2) |')
    const composition = test.compose('밥')
    // 브라우저는 초점을 잃을 때 조합 중이던 글자를 확정한다.
    test.dom.addEventListener('blur', () => composition.end(), { once: true })
    press(marker('(2)'))
    await Promise.resolve()
    moveTo(upper(0))
    release(upper(0))
    expect(test.lines()).toEqual(['(1) 밥|', '(2) 하나'])
  })
})
