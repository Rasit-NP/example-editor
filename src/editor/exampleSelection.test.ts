import { afterEach, describe, expect, it } from 'vitest'
import { getNumbering } from './exampleNumbering'
import { expectMove, expectNoChange } from './moveAssertions'
import { TestEditor } from './testEditor'

const CTRL = { ctrlKey: true }
const SHIFT = { shiftKey: true }
const ALT = { altKey: true }

let test: TestEditor

function open(...lines: string[]) {
  test = new TestEditor(...lines)
}

afterEach(() => test.destroy())

describe('번호와 기호 누르기', () => {
  it('번호를 누르면 예문 전체가, 기호를 누르면 그 하위 예문만 선택된다', () => {
    open('문단|', '(1) 하나', '가. 둘', '나. 셋', '(2) 넷')
    test.click('(1)')
    expect(test.selected()).toBe('(1)')
    expect(test.dom.querySelector('.selected')?.textContent).toBe('(1)하나가.둘나.셋')
    test.click('나.')
    expect(test.selected()).toBe('나.')
    expect(test.dom.querySelector('.selected')?.textContent).toBe('나.셋')
  })

  it('글이 빈 예문과 하위 예문도 선택된다', () => {
    open('문단|', '(1) ', '가. ')
    test.click('(1)')
    expect(test.selected()).toBe('(1)')
    test.click('가.')
    expect(test.selected()).toBe('가.')
  })

  it('초점이 편집기로 온다', () => {
    open('(1) 하나|')
    test.click('(1)')
    expect(document.activeElement).toBe(test.dom)
  })

  it('다른 예문이 앞에 생기거나 사라져도 선택이 따라간다', () => {
    open('(1) 하나|', '(2) 둘')
    test.click('(2)')
    const { tr, schema, doc } = test.editor.state
    test.editor.view.dispatch(tr.insert(0, schema.node('paragraph')))
    expect(test.selected()).toBe('(2)')
    test.editor.view.dispatch(test.editor.state.tr.delete(0, 2 + doc.child(0).nodeSize))
    expect(test.selected()).toBe('(1)')
    expect(test.lines()).toEqual(['(1) 둘'])
  })
})

describe('선택한 예문 지우기', () => {
  it.each([
    ['Backspace', {}],
    ['Delete', {}],
    ['Backspace', CTRL],
    ['Delete', CTRL],
  ])('%s %o: 하위 예문까지 지우고 한 번에 되돌린다', (key, options) => {
    open('문단|', '(1) 하나', '가. 둘', '(2) 셋')
    const ids = test.ids()
    test.click('(1)')
    expect(test.press(key, options)).toBe(true)
    expect(test.lines()).toEqual(['문단|', '(1) 셋'])
    test.undo()
    expect(test.lines()).toEqual(['문단', '(1) 하나', '가. 둘', '(2) 셋'])
    expect(test.ids()).toEqual(ids)
    expect(test.selected()).toBe('(1)')
  })

  it('하위 예문만 지우고, 하나뿐이었으면 번호 줄을 남긴다', () => {
    open('(1) |', '가. 하나', '나. 둘')
    test.click('나.')
    test.press('Delete')
    expect(test.lines()).toEqual(['(1) ', '가. 하나|'])
    test.click('가.')
    test.press('Backspace')
    expect(test.lines()).toEqual(['(1) |'])
  })

  it('하나뿐인 예문을 지우면 빈 문단이 남는다', () => {
    open('(1) 하나|', '가. 둘')
    test.click('(1)')
    test.press('Delete')
    expect(test.lines()).toEqual(['|'])
    expect(() => test.editor.state.doc.check()).not.toThrow()
  })
})

describe('선택한 채 입력하기', () => {
  it('글자를 입력하면 지워지지 않고 글의 끝에 이어진다', () => {
    open('(1) 하나|', '가. 둘')
    test.click('(1)')
    test.type('글((')
    expect(test.lines()).toEqual(['(1) 하나글((|', '가. 둘'])
    expect(test.selected()).toBeNull()
  })

  it('Enter와 Shift+Enter, Tab은 아무것도 바꾸지 않는다', () => {
    open('(1) 하나|', '가. ')
    test.click('가.')
    expectNoChange(test, () => {
      expect(test.press('Enter')).toBe(true)
      expect(test.press('Enter', SHIFT)).toBe(true)
      expect(test.press('Tab')).toBe(true)
    })
    expect(test.selected()).toBe('가.')
  })

  it('한글을 조합하기 시작하는 키를 누르면 선택을 풀고 글의 끝에 커서를 둔다', () => {
    open('(1) 하나|', '가. 둘')
    test.click('(1)')
    expect(test.press('Process')).toBe(false)
    expect(test.lines()).toEqual(['(1) 하나|', '가. 둘'])
    expect(test.selected()).toBeNull()
  })

  it.each([
    ['(1)', '(1) 밥', '가. 둘'],
    ['가.', '(1) ', '가. 밥'],
  ])('키 이벤트 없이 조합이 시작돼도 선택한 %s이 지워지지 않는다', async (marker, ...after) => {
    const before = after.map((line) => line.replace('밥', ''))
    open(`${before[0]}|`, before[1]!)
    const ids = test.ids()
    test.click(marker)
    test.compose('밥').end()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(test.lines().map((line) => line.replace('|', ''))).toEqual(after)
    expect(test.ids()).toEqual(ids)
  })

  it.each([
    ['ArrowLeft', {}, '(1) |하나'],
    ['ArrowUp', {}, '(1) |하나'],
    ['Home', {}, '(1) |하나'],
    ['ArrowRight', {}, '(1) 하나|'],
    ['ArrowDown', {}, '(1) 하나|'],
    ['End', {}, '(1) 하나|'],
  ])('%s를 누르면 글로 커서가 간다', (key, options, line) => {
    open('문단|', '(1) 하나', '가. 둘')
    test.click('(1)')
    expect(test.press(key, options)).toBe(true)
    expect(test.lines()).toEqual(['문단', line, '가. 둘'])
    expect(test.selected()).toBeNull()
  })

  it('Ctrl+Home과 Ctrl+End는 문서의 처음과 끝으로 간다', () => {
    open('문단|', '(1) 하나', '가. 둘')
    test.click('(1)')
    test.press('Home', CTRL)
    expect(test.lines()[0]).toBe('|문단')
    test.click('(1)')
    test.press('End', CTRL)
    expect(test.lines()[2]).toBe('가. 둘|')
  })

  it('Ctrl+B는 선택한 예문의 글을 모두 굵게 하고 선택을 유지한다', () => {
    open('(1) 하나|', '가. 둘', '(2) 셋')
    test.click('(1)')
    test.press('b', CTRL)
    expect(test.dom.querySelectorAll('strong')).toHaveLength(2)
    expect(test.selected()).toBe('(1)')
  })
})

describe('선택한 채 쓰는 다른 키', () => {
  it('Alt+↑, Alt+↓는 선택한 하위 예문을 옮기고 선택을 유지한다', () => {
    open('(1) |', '가. 하나', '나. 둘', '(2) 셋')
    test.click('가.')
    expectMove(
      test,
      () => test.press('ArrowDown', ALT),
      '(1) ', '가. 둘', '나. 하나', '(2) 셋',
    )
    test.press('ArrowDown', ALT)
    expect(test.lines()).toEqual(['(1) ', '가. 둘', '(2) 셋', '가. 하나'])
    expect(test.selected()).toBe('가.')
    test.press('ArrowUp', ALT)
    expect(test.selected()).toBe('나.')
  })

  it('예문을 선택하고 Alt+↑, Alt+↓를 누르면 하위 예문이 움직이지 않는다', () => {
    open('(1) 하나|', '가. 둘', '(2) 셋')
    test.click('(1)')
    expectNoChange(test, () => expect(test.press('ArrowDown', ALT)).toBe(true))
    expect(test.selected()).toBe('(1)')
  })

  it('Alt+Shift+↑, Alt+Shift+↓는 선택한 예문을 옮기고 선택을 유지한다', () => {
    open('(1) 하나|', '가. 둘', '(2) 셋', '문단')
    test.click('(1)')
    const keys = { ...ALT, ...SHIFT }
    expectMove(
      test,
      () => test.press('ArrowDown', keys),
      '(1) 셋', '(2) 하나', '가. 둘', '문단',
    )
    test.press('ArrowDown', keys)
    expect(test.lines()).toEqual(['(1) 셋', '문단', '(2) 하나', '가. 둘'])
    expect(test.selected()).toBe('(2)')
    test.click('가.')
    test.press('ArrowUp', keys)
    expect(test.lines()).toEqual(['(1) 셋', '(2) 하나', '가. 둘', '문단'])
    expect(test.selected()).toBe('가.')
  })

  it('Ctrl+Enter는 선택한 예문 아래에 새 예문을 넣는다', () => {
    open('(1) 하나|', '가. 둘', '(2) 셋')
    test.click('(1)')
    test.press('Enter', CTRL)
    expect(test.lines()).toEqual(['(1) 하나', '가. 둘', '(2) |', '(3) 셋'])
    test.undo()
    test.click('가.')
    test.press('Enter', CTRL)
    expect(test.lines()).toEqual(['(1) 하나', '가. 둘', '(2) |', '(3) 셋'])
  })

  it('Alt+Enter는 선택한 예문의 마지막이나 선택한 하위 예문의 다음에 추가한다', () => {
    open('(1) 하나|', '가. 둘', '나. 셋')
    test.click('가.')
    test.press('Enter', ALT)
    expect(test.lines()).toEqual(['(1) 하나', '가. 둘', '나. |', '다. 셋'])
    test.click('(1)')
    test.press('Enter', ALT)
    expect(test.lines()).toEqual(['(1) 하나', '가. 둘', '나. ', '다. 셋', '라. |'])
  })

  it('Ctrl+K는 선택한 예문의 글 끝에 참조를 넣고, Esc로 닫으면 선택이 남는다', () => {
    open('(1) 하나|', '가. 둘', '(2) 셋')
    const input = () => document.querySelector<HTMLInputElement>('.reference-popup input')!
    const send = (key: string) =>
      input().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))

    test.click('(1)')
    test.press('k', CTRL)
    send('Escape')
    expect(input()).toBeNull()
    expect(test.selected()).toBe('(1)')

    test.press('k', CTRL)
    input().value = '2'
    input().dispatchEvent(new InputEvent('input'))
    send('Enter')
    expect(test.lines()).toEqual(['(1) 하나[(2)]|', '가. 둘', '(2) 셋'])
    expect(getNumbering(test.editor.state).size).toBe(3)
  })

  it('Ctrl+A는 문서 전체를 선택한다', () => {
    open('(1) 하나|', '가. 둘', '(2) 셋')
    test.click('가.')
    test.press('a', CTRL)
    expect(test.selected()).toBeNull()
    test.press('Delete')
    expect(test.lines()).toEqual(['|'])
  })
})
