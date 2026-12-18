import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_NUMBERING_SETTINGS, type NumberingSettings } from '../numbering/numbering'
import { getBrokenReferences, setNumberingSettings } from './exampleNumbering'
import { TestEditor } from './testEditor'

const CTRL = { ctrlKey: true }
/** 예문 (1)~(8). (1)에는 하위 예문 가~다가 있다. */
const EIGHT = [
  '|',
  '(1) 하나',
  '가. 첫째',
  '나. 둘째',
  '다. 셋째',
  ...['둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟'].map((text, i) => `(${i + 2}) ${text}`),
]

let test: TestEditor

function open(...lines: string[]) {
  test = new TestEditor(...lines)
  test.dom.focus()
}

/** 커서 표시를 뺀 줄 */
function plain(): string[] {
  return test.lines().map((line) => line.replaceAll('|', ''))
}

function change(settings: Partial<NumberingSettings>) {
  setNumberingSettings(test.editor, { ...DEFAULT_NUMBERING_SETTINGS, ...settings })
}

/** 참조 목록을 열고 번호를 입력해 Enter로 넣는다. */
function insertByNumbers(query: string) {
  test.press('k', CTRL)
  const input = document.querySelector<HTMLInputElement>('.reference-popup input')!
  input.value = query
  input.dispatchEvent(new InputEvent('input', { bubbles: true }))
  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true, cancelable: true }),
  )
}

/** 예문 하나를 통째로 선택해서 글이 `text`인 예문의 끝으로 끌어 놓는다. */
function moveExample(marker: string, text: string) {
  test.click(marker)
  test.drop(text, text.length)
}

afterEach(() => test.destroy())

describe('묶음·범위 참조의 수용 시나리오', () => {
  it('(3)~(5)의 (4)를 맨 뒤로 옮기면 나눠서 보이고, 실행 취소 한 번에 돌아온다', () => {
    open(...EIGHT)
    insertByNumbers('3~5')
    test.type('는')
    expect(test.lines()[0]).toBe('[(3)~(5)]는|')

    moveExample('(4)', '여덟')
    expect(plain().slice(-2)).toEqual(['(7) 여덟', '(8) 넷'])
    expect(plain()[0]).toBe('[(3), (4), (8)]은')
    change({ pairStyle: 'range' })
    expect(plain()[0]).toBe('[(3)~(4), (8)]은')

    test.undo()
    expect(plain()[0]).toBe('[(3)~(5)]는')
    expect(plain()[7]).toBe('(4) 넷')
  })

  it('범위 한가운데에 새로 넣은 예문은 범위에 들어가지 않는다', () => {
    open(...EIGHT)
    insertByNumbers('3~5')
    test.putCursor('셋')
    test.press('Enter', CTRL)
    expect(plain()[0]).toBe('[(3), (5), (6)]')
    change({ pairStyle: 'range' })
    expect(plain()[0]).toBe('[(3), (5)~(6)]')
  })

  it('(1가~다)의 나를 지우면 경고 뒤 (1가, 나)가 되고, 실행 취소로 돌아온다', () => {
    open(...EIGHT)
    insertByNumbers('1가~다')
    expect(test.lines()[0]).toBe('[(1가~다)]|')

    test.click('나.')
    test.press('Backspace')
    expect(test.question()).toBe(
      '지우려는 하위 예문을 참조하는 곳이 1군데 있습니다. 지우면 그 참조에서 빠지고, 남은 것만 표시됩니다.',
    )
    test.answer('지우기')
    expect(plain().slice(0, 4)).toEqual(['[(1가, 나)]', '(1) 하나', '가. 첫째', '나. 셋째'])
    expect(getBrokenReferences(test.editor.state)).toEqual([])

    test.undo()
    expect(plain()[0]).toBe('[(1가~다)]')
  })

  it('모두 지우면 오류 참조가 되고 오류 개수에 센다', () => {
    open(...EIGHT)
    insertByNumbers('1가, 나')
    test.click('(1)')
    test.press('Delete')
    expect(test.question()).toBe(
      '지우려는 예문을 참조하는 곳이 1군데 있습니다. 지우면 그 참조는 (??)로 표시됩니다.',
    )
    test.answer('지우기')
    expect(plain()[0]).toBe('[(??)]')
    expect(getBrokenReferences(test.editor.state)).toHaveLength(1)
  })

  it('일부가 빠지는 참조와 오류가 되는 참조가 함께 있으면 둘 다 알린다', () => {
    open('[(1)+(2)] [(1)]', '(1) 하나', '(2) 둘')
    test.click('(1)')
    test.press('Delete')
    expect(test.question()).toBe(
      '지우려는 예문을 참조하는 곳이 2군데 있습니다. 지우면 그 참조에서 빠지고, 가리키는 것이 모두 없어지는 참조는 (??)로 표시됩니다.',
    )
    test.answer('지우기')
    expect(plain()[0]).toBe('[(1)] [(??)]')
  })

  it('잘라낼 때는 묻지 않고, 다른 곳에 붙이면 다시 나타난다', () => {
    open(...EIGHT)
    insertByNumbers('3~5')
    test.click('(4)')
    const clipboard = test.cut()
    expect(test.question()).toBeNull()
    expect(plain()[0]).toBe('[(3), (4)]')
    test.putCursor('여덟')
    test.paste(clipboard)
    expect(plain()[0]).toBe('[(3), (4), (8)]')
  })
})

describe('목록에서 여러 개 고르기와 참조 고치기의 수용 시나리오', () => {
  const input = () => document.querySelector<HTMLInputElement>('.reference-popup input')!
  const key = (key: string, init: KeyboardEventInit = {}) =>
    input().dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    )
  const search = (text: string) => {
    input().value = text
    input().dispatchEvent(new InputEvent('input', { bubbles: true }))
  }

  it('(3)에서 Shift+↓ 두 번이면 3~5, (4)를 Ctrl+클릭으로 빼면 3, 5가 되고 Enter로 넣는다', () => {
    open('|', ...['하나', '둘', '셋', '넷', '다섯', '여섯'].map((text, i) => `(${i + 1}) ${text}`))
    test.press('k', CTRL)
    key('ArrowDown')
    key('ArrowDown')
    key('ArrowDown', { shiftKey: true })
    key('ArrowDown', { shiftKey: true })
    expect(input().value).toBe('3~5')
    const four = [...document.querySelectorAll('.reference-popup [role="option"]')][3]!
    four.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }))
    expect(input().value).toBe('3, 5')
    key('Enter')
    expect(test.lines()[0]).toBe('[(3), (5)]|')
  })

  it('굵은 (2)는을 골라 Ctrl+K로 (3)으로 고치면 굵은 (3)은이 되고, 실행 취소 한 번에 돌아온다', () => {
    open('[(2)]는|', '(1) 하나', '(2) 둘', '(3) 셋')
    test.editor.commands.setTextSelection({ from: 1, to: 3 })
    test.editor.commands.toggleBold()
    test.editor.commands.setNodeSelection(1)
    test.press('k', CTRL)
    expect(input().value).toBe('2')
    search('3')
    key('Enter')
    expect(plain()[0]).toBe('[(3)]은')
    expect(test.dom.querySelector('strong')?.textContent).toBe('(3)은')
    expect(document.querySelectorAll('.reference')).toHaveLength(1)
    test.undo()
    expect(plain()[0]).toBe('[(2)]는')
  })
})

describe('묶음·범위 참조와 복사', () => {
  it('함께 복사한 예문은 사본을 가리키고 나머지는 원래 것을 가리킨다', () => {
    open('(1) |하나 [(1)+(2)+(3)]', '(2) 둘|', '(3) 셋')
    const clipboard = test.copy()
    test.putCursor('셋')
    test.paste(clipboard)
    expect(plain()).toEqual([
      '(1) 하나 [(1)~(3)]',
      '(2) 둘',
      '(3) 셋',
      '(4) 하나 [(3)~(5)]',
      '(5) 둘',
    ])
  })

  it('한글로 옮길 때 화면에 보이는 그대로 담는다', () => {
    const examples = ['(1) 하나', '가. 첫째', '나. 둘째', '(2) 둘', '(3) 셋', '(4) 넷', '(5) 다섯']
    open('|[(1가)+(1나)+(2)]는 [(3)+(4)+(5)+(9)]|', ...examples)
    expect(test.lines()[0]).toBe('|[(1가, 나), (2)]는 [(3)~(5)]|')
    expect(test.copy().getData('text/plain')).toBe('(1가, 나), (2)는 (3)~(5)')
  })
})
