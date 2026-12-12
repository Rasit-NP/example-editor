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
})
