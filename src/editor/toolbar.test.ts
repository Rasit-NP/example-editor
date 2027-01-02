import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TestEditor } from './testEditor'
import { createToolbar } from './toolbar'

describe('createToolbar', () => {
  let test: TestEditor
  let toolbar: HTMLElement

  beforeEach(() => {
    toolbar = document.createElement('div')
    document.body.append(toolbar)
  })

  afterEach(() => {
    test.destroy()
    toolbar.remove()
  })

  function open(...lines: string[]) {
    test = new TestEditor(...lines)
    createToolbar(toolbar, test.editor)
  }

  function button(label: string): HTMLButtonElement {
    const found = [...toolbar.querySelectorAll('button')].find(
      (element) => element.textContent === label,
    )
    if (!found) throw new Error(`[${label}] 버튼이 없습니다.`)
    return found
  }

  it('버튼을 기능별로 네 묶음으로 나누고, 복사했다는 글과 오류 개수는 묶음 밖의 끝에 둔다', () => {
    open('문단|')
    const groups = [...toolbar.querySelectorAll('[role="group"]')]
    expect(
      groups.map((group) => [...group.children].map(({ textContent }) => textContent)),
    ).toEqual([
      ['예문', '하위 예문', '참조'],
      ['참고문헌', '줄 번호'],
      ['설정', '전체 복사'],
      ['도움말', '업데이트 내역'],
    ])
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
      '예문과 참조 넣기',
      '참고문헌과 줄 번호 보기',
      '설정과 복사',
      '도움말과 업데이트 내역',
    ])
    const [status, broken, ...rest] = [...toolbar.children].slice(groups.length)
    expect(status!.getAttribute('role')).toBe('status')
    expect(broken!.textContent).toBe('오류 0개')
    expect(rest).toEqual([])
  })

  it('모든 버튼의 글자 앞에 화면 낭독기가 읽지 않는 아이콘을 둔다', () => {
    open('문단|')
    const buttons = [...toolbar.querySelectorAll('button')]
    expect(buttons).toHaveLength(10)
    for (const element of buttons) {
      expect(element.firstElementChild!.matches('svg[aria-hidden="true"]')).toBe(true)
      expect(element.textContent).not.toBe('')
    }
  })

  it('[예문]은 커서 아래에 빈 예문을 넣고 커서를 그 안에 둔다', () => {
    open('문|단', '다음')
    button('예문').click()
    expect(test.lines()).toEqual(['문단', '(1) |', '다음'])
    expect(document.activeElement).toBe(test.dom)
  })

  it('예문에서 [하위 예문]은 글을 남기고 마지막에 추가한다', () => {
    open('(1) 예|문', '가. 하나')
    button('하위 예문').click()
    expect(test.lines()).toEqual(['(1) 예문', '가. 하나', '나. |'])
    test.undo()
    expect(test.lines()).toEqual(['(1) 예|문', '가. 하나'])
  })

  it('하위 예문에서 [하위 예문]은 그다음에 추가한다', () => {
    open('(1) ', '가. 하|나', '나. 둘')
    button('하위 예문').click()
    expect(test.lines()).toEqual(['(1) ', '가. 하나', '나. |', '다. 둘'])
    expect(new Set(test.ids()).size).toBe(4)
  })

  it('[하위 예문]의 설명에 단축키를 적는다', () => {
    open('(1) |')
    expect(button('하위 예문').title).toBe('하위 예문 추가 (Alt+Enter)')
  })

  it('[하위 예문]은 커서가 예문 안에 있을 때만 누를 수 있다', () => {
    open('문단|', '(1) 하나')
    expect(button('하위 예문').disabled).toBe(true)

    test.editor.commands.setTextSelection(6)
    expect(test.lines()).toEqual(['문단', '(1) |하나'])
    expect(button('하위 예문').disabled).toBe(false)

    test.editor.commands.setTextSelection(1)
    expect(button('하위 예문').disabled).toBe(true)
  })

  it('버튼을 눌러도 편집기의 초점을 빼앗지 않는다', () => {
    open('문단|')
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    button('예문').dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  describe('[줄 번호]', () => {
    const pressed = () => button('줄 번호').getAttribute('aria-pressed')

    it.each([true, false])('처음 상태(%s)를 보여 주고, 누를 때마다 뒤집어 알린다', (isShown) => {
      test = new TestEditor('문|단')
      const toggled: boolean[] = []
      createToolbar(toolbar, test.editor, {
        isLineNumbersShown: isShown,
        onToggleLineNumbers: (next) => toggled.push(next),
      })
      expect(pressed()).toBe(String(isShown))
      button('줄 번호').click()
      expect(pressed()).toBe(String(!isShown))
      button('줄 번호').click()
      expect(pressed()).toBe(String(isShown))
      expect(toggled).toEqual([!isShown, isShown])
    })

    it('눌러도 문서와 커서가 그대로다', () => {
      open('문|단', '(1) 하나')
      const { doc } = test.editor.state
      button('줄 번호').click()
      expect(test.lines()).toEqual(['문|단', '(1) 하나'])
      expect(test.editor.state.doc).toBe(doc)
    })
  })

  describe('오류 참조의 개수', () => {
    const count = () => toolbar.querySelector<HTMLButtonElement>('.broken-references')!

    it('없으면 0개로 보이고 누를 수 없다', () => {
      open('[(1)]|', '(1) 하나')
      expect(toolbar.lastElementChild).toBe(count())
      expect(count().textContent).toBe('오류 0개')
      expect(count().disabled).toBe(true)
    })

    it('지우기, 실행 취소, 붙여넣기 직후에 맞게 바뀐다', () => {
      open('[(1)]| [(1가)]', '(1) 하나', '가. 둘', '문단')
      test.click('(1)')
      test.press('Delete')
      expect(count().textContent).toBe('오류 0개')
      test.answer('지우기')
      expect(count().textContent).toBe('오류 2개')
      expect(count().disabled).toBe(false)
      test.undo()
      expect(count().textContent).toBe('오류 0개')

      test.click('(1)')
      const clipboard = test.cut()
      expect(count().textContent).toBe('오류 2개')
      test.putCursor('문단')
      test.paste(clipboard)
      expect(count().textContent).toBe('오류 0개')
    })

    it('누를 때마다 커서 다음의 오류 참조를 선택하고, 마지막 다음에는 처음으로 돌아간다', () => {
      open('[(9)] 문단', '(1) 예|문 [(1)] [(8)]', '가. [(9)]')
      const next = () => {
        count().click()
        return test.lines()
      }
      expect(count().textContent).toBe('오류 3개')
      expect(next()[1]).toBe('(1) 예문 [(1)] |[(??)]|')
      expect(document.activeElement).toBe(test.dom)
      expect(next()[2]).toBe('가. |[(??)]|')
      expect(next()[0]).toBe('|[(??)]| 문단')
      expect(next()[1]).toBe('(1) 예문 [(1)] |[(??)]|')
    })

    it('가리키는 문헌이 없는 인용도 함께 세고 문서 순서대로 옮겨 간다', () => {
      open('[(9)] |', '(1) 하나', '[(8)]')
      test.cite('없는 문헌')
      expect(count().textContent).toBe('오류 3개')
      test.editor.commands.setTextSelection(1)
      const next = () => {
        count().click()
        return test.lines()
      }
      next()
      expect(next()[0]).toBe('[(??)] |[(??)]|')
      expect(next()[2]).toBe('|[(??)]|')
      expect(next()[0]).toBe('|[(??)]| [(??)]')
    })

    it('커서 바로 뒤에 있는 오류 참조를 건너뛰지 않는다', () => {
      open('[(9)]|[(8)]')
      count().click()
      expect(test.lines()).toEqual(['[(??)]|[(??)]|'])
    })

    it('하나뿐이면 눌러도 그 참조가 선택되어 있고, 문서는 바뀌지 않는다', () => {
      open('문단|', '(1) [(9)]')
      const { doc } = test.editor.state
      count().click()
      count().click()
      expect(test.lines()).toEqual(['문단', '(1) |[(??)]|'])
      expect(test.editor.state.doc).toBe(doc)
    })
  })
})
