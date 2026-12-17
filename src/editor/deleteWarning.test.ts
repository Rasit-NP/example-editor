import { undoDepth } from '@tiptap/pm/history'
import { afterEach, describe, expect, it } from 'vitest'
import { TestEditor } from './testEditor'

let test: TestEditor

function open(...lines: string[]) {
  test = new TestEditor(...lines)
}

afterEach(() => test.destroy())

const withoutCursor = (line: string) => line.replaceAll('|', '')

/** 묻지 않고 바로 적용되는지 본다. */
function expectNotAsked(action: () => void, ...after: string[]) {
  action()
  expect(test.question()).toBeNull()
  expect(test.lines()).toEqual(after)
}

/**
 * `count`군데에서 참조한다고 묻는지 본다.
 * [취소]하면 문서와 선택과 초점이 그대로이고, [지우기]를 누르면 `after`가 되며 실행 취소 한 번으로 돌아와야 한다.
 */
function expectAsked(
  action: () => void,
  { name, count }: { name: '예문' | '하위 예문'; count: number },
  ...after: string[]
) {
  const { doc, selection } = test.editor.state
  const before = test.lines()
  const html = test.dom.innerHTML
  const depth = undoDepth(test.editor.state)
  const expectUnchanged = () => {
    expect(test.editor.state.doc).toBe(doc)
    expect(test.editor.state.selection.eq(selection)).toBe(true)
    expect(test.lines()).toEqual(before)
    expect(undoDepth(test.editor.state)).toBe(depth)
  }

  action()
  expect(test.question()).toBe(
    `지우려는 ${name}을 참조하는 곳이 ${count}군데 있습니다. 지우면 그 참조는 (??)로 표시됩니다.`,
  )
  expect(document.activeElement?.textContent).toBe('취소')
  expectUnchanged()
  test.answer('취소')
  expect(test.question()).toBeNull()
  expectUnchanged()
  expect(test.dom.innerHTML.replace(' ProseMirror-focused', '')).toBe(html)
  expect(document.activeElement).toBe(test.dom)

  action()
  test.answer('지우기')
  expect(test.question()).toBeNull()
  expect(test.lines()).toEqual(after)
  expect(document.activeElement).toBe(test.dom)
  expect(undoDepth(test.editor.state)).toBe(depth + 1)
  const { doc: docAfter } = test.editor.state
  expect(() => docAfter.check()).not.toThrow()

  test.undo()
  expect(test.question()).toBeNull()
  expect(test.editor.state.doc.eq(doc)).toBe(true)
  expect(test.lines().map(withoutCursor)).toEqual(before.map(withoutCursor))
  test.redo()
  expect(test.question()).toBeNull()
  expect(test.editor.state.doc.eq(docAfter)).toBe(true)
}

const example = (count: number) => ({ name: '예문', count }) as const
const subExample = (count: number) => ({ name: '하위 예문', count }) as const

describe('참조 중인 예문이 사라지기 전에 묻는다', () => {
  it('Shift+Tab으로 하위 예문을 예문의 글로 되돌릴 때', () => {
    open('[(1가)]와 [(1)]', '(1) ', '가. 하|나')
    expectAsked(() => test.press('Tab', { shiftKey: true }), subExample(1), '[(??)]와 [(1)]', '(1) 하|나')
  })

  it.each(['Delete', 'Backspace'])('번호를 눌러 선택하고 %s를 누를 때', (key) => {
    open('[(1)]|과 [(1)]', '(1) 하나', '(2) 둘')
    test.click('(1)')
    expectAsked(() => test.press(key), example(2), '[(??)]과 [(??)]|', '(1) 둘')
  })

  it('하위 예문을 가리키던 참조도 센다', () => {
    open('[(1)]| [(1가)] [(1나)] [(2)]', '(1) 하나', '가. 둘', '나. 셋', '(2) 넷')
    test.click('(1)')
    expectAsked(
      () => test.press('Delete'),
      example(3),
      '[(??)] [(??)] [(??)] [(1)]|',
      '(1) 넷',
    )
  })

  it('이미 오류인 참조와 함께 지워지는 참조는 세지 않는다', () => {
    open('[(9)]| [(1)]', '(1) 하나', '가. [(1)]', '(2) 둘')
    test.click('(1)')
    expectAsked(() => test.press('Delete'), example(1), '[(??)] [(??)]|', '(1) 둘')
  })

  it('기호를 눌러 선택하고 지울 때', () => {
    open('[(1가)]|', '(1) ', '가. 하나', '나. 둘')
    test.click('가.')
    expectAsked(() => test.press('Delete'), subExample(1), '[(??)]', '(1) |', '가. 둘')
  })

  it('하위 예문의 맨 앞에서 Backspace를 눌러 앞줄과 합칠 때', () => {
    open('[(1나)]', '(1) ', '가. 하나', '나. |둘')
    expectAsked(() => test.press('Backspace'), subExample(1), '[(??)]', '(1) ', '가. 하나|둘')
  })

  it('앞줄의 끝에서 Delete를 눌러 합칠 때', () => {
    open('[(1가)]', '(1) 하나|', '가. 둘')
    expectAsked(() => test.press('Delete'), subExample(1), '[(??)]', '(1) 하나|둘')
  })

  it('빈 하위 예문에서 Backspace를 누를 때', () => {
    open('[(1나)]', '(1) ', '가. 하나', '나. |')
    expectAsked(() => test.press('Backspace'), subExample(1), '[(??)]', '(1) ', '가. 하나|')
  })

  it('빈 하위 예문에서 Enter를 눌러 나갈 때', () => {
    open('[(1나)]', '(1) ', '가. 하나', '나. |')
    expectAsked(() => test.press('Enter'), subExample(1), '[(??)]', '(1) ', '가. 하나', '|')
  })

  it('빈 예문을 문단으로 바꿀 때', () => {
    open('[(1)]', '(1) |', '(2) 둘')
    expectAsked(() => test.press('Backspace'), example(1), '[(??)]', '|', '(1) 둘')
  })

  it('여러 줄을 선택하고 Enter를 누를 때', () => {
    open('[(1나)]', '(1) ', '가. 하|나', '나. 둘', '다. 셋|넷')
    const [, , second] = test.ids()
    expectAsked(
      () => test.press('Enter'),
      subExample(1),
      '[(??)]',
      '(1) ',
      '가. 하',
      '나. |넷',
    )
    expect(test.ids()).not.toContain(second)
  })

  it('전체를 선택하고 지울 때는 참조도 사라지므로 묻지 않는다', () => {
    open('[(1)]|', '(1) 하나')
    test.editor.commands.selectAll()
    expectNotAsked(() => test.press('Delete'), '|')
  })

  it('문단부터 문단까지 선택해서 사이의 예문을 지울 때', () => {
    open('[(1)]앞|뒤', '(1) 하나', '가. 둘', '문|단')
    expectAsked(() => test.press('Delete'), example(1), '[(??)]앞|단')
  })

  it('여러 하위 예문에 걸쳐 선택하고 글자를 입력할 때', () => {
    open('[(1나)] [(1나)]', '(1) ', '가. 하|나', '나. 둘|셋')
    expectAsked(() => test.type('a'), subExample(2), '[(??)] [(??)]', '(1) ', '가. 하a|셋')
  })

  it('선택한 글 위에 붙여 넣을 때', () => {
    open('[(1나)]', '(1) ', '가. 하|나', '나. 둘|셋')
    expectAsked(() => test.paste('글'), subExample(1), '[(??)]', '(1) ', '가. 하글|셋')
  })

  it('붙여 넣은 예문이 선택한 예문을 통째로 바꿀 때', () => {
    open('[(1)]', '(1) |하나|', '(2) 둘')
    test.click('(2)')
    const clipboard = test.copy()
    test.putCursor('하나', 0)
    test.editor.commands.setTextSelection({ from: 5, to: 7 })
    expect(test.lines()).toEqual(['[(1)]', '(1) |하나|', '(2) 둘'])
    expectAsked(() => test.paste(clipboard), example(1), '[(??)]', '(1) 둘|', '(2) 둘')
  })

  it('끌어서 놓은 글에 예문이 일부만 들어 있어서 흩어질 때', () => {
    open('[(1가)]', '(1) 하|나', '가. 둘', '(2) 셋|넷', '문단')
    expectAsked(
      () => test.drop('문단', 2),
      subExample(1),
      '[(??)]',
      '(1) 하넷',
      '문단나',
      '둘',
      '셋|',
    )
  })
})

describe('묻지 않는다', () => {
  it('참조하지 않는 예문을 지울 때', () => {
    open('[(2)]|', '(1) 하나', '(2) 둘')
    test.click('(1)')
    expectNotAsked(() => test.press('Delete'), '[(1)]|', '(1) 둘')
  })

  it('참조와 대상을 함께 지울 때', () => {
    open('앞|[(1)]', '(1) 하나', '가. [(1)]|', '끝')
    expectNotAsked(() => test.press('Delete'), '앞|', '끝')
  })

  it('참조 중인 예문을 잘라낼 때', () => {
    open('[(1)]|', '(1) 하나', '(2) 둘')
    test.click('(1)')
    expectNotAsked(() => test.cut(), '[(??)]|', '(1) 둘')
  })

  it('글을 선택해서 잘라낼 때', () => {
    open('[(1나)]', '(1) ', '가. 하|나', '나. 둘', '다. 셋|넷')
    expectNotAsked(() => test.cut(), '[(??)]', '(1) ', '가. 하|', '나. 넷')
  })

  it('실행 취소하거나 다시 실행해서 참조 중인 예문이 사라질 때', () => {
    open('[(1)]|', '(1) 하나')
    test.click('(1)')
    const clipboard = test.cut()
    test.paste(clipboard)
    expect(test.lines()).toEqual(['[(1)]', '(1) 하나|'])
    expectNotAsked(() => test.undo(), '[(??)]|')
    expectNotAsked(() => test.undo(), '[(1)]', '(1) 하나')
    expectNotAsked(() => test.redo(), '[(??)]|')
  })

  it('키로 옮길 때', () => {
    open('[(1)] [(1가)]', '(1) 하|나', '가. 둘', '(2) 셋')
    expectNotAsked(
      () => test.press('ArrowDown', { altKey: true, shiftKey: true }),
      '[(2)] [(2가)]',
      '(1) 셋',
      '(2) 하|나',
      '가. 둘',
    )
  })

  it('글을 끌어 놓아서 예문을 옮길 때', () => {
    open('[(1)]', '(1) |하나', '가. 둘|', '(2) 셋')
    expectNotAsked(() => test.drop('셋', 1), '[(2)]', '(1) 셋', '(2) 하나', '가. 둘|')
  })

  it('복사한 예문을 바로 그 예문 위에 붙일 때', () => {
    open('[(1)]', '(1) |하나', '가. 둘|', '(2) 셋')
    const clipboard = test.copy()
    expectNotAsked(() => test.paste(clipboard), '[(1)]', '(1) 하나', '가. 둘|', '(2) 셋')
  })

  it('문서를 프로그램으로 통째로 바꿀 때', () => {
    open('[(1)]|', '(1) 하나')
    const [paragraph] = test.editor.getJSON().content
    test.editor.commands.setContent({ type: 'doc', content: [paragraph!] })
    expect(test.question()).toBeNull()
    expect(test.lines()).toEqual(['[(??)]|'])
  })
})

describe('확인 창', () => {
  const lines = ['[(1)]|', '(1) 하나', '(2) 둘']

  function ask() {
    open(...lines)
    test.click('(1)')
    test.press('Delete')
  }

  function pressInDialog(key: string, options: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
    document.activeElement!.dispatchEvent(event)
    return event
  }

  it('화면을 읽어 주는 도구가 창의 이름과 글을 읽을 수 있다', () => {
    ask()
    const dialog = test.dialog()!
    expect(dialog.getAttribute('role')).toBe('alertdialog')
    expect(dialog.getAttribute('aria-label')).toBe('예문 지우기')
    const message = document.getElementById(dialog.getAttribute('aria-describedby')!)
    expect(message?.textContent).toBe(test.question())
  })

  it('브라우저가 Esc로 창을 닫으면 취소한다', () => {
    ask()
    test.dialog()!.dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(document.querySelector('dialog')).toBeNull()
    expect(test.selected()).toBe('(1)')
    expect(test.lines().map(withoutCursor)).toEqual(lines.map(withoutCursor))
    expect(document.activeElement).toBe(test.dom)
  })

  it('누르고 있어서 반복되는 키는 창에서 막고, 새로 누른 키는 막지 않는다', () => {
    ask()
    for (const key of ['Enter', ' ', 'Delete', 'Backspace']) {
      expect(pressInDialog(key, { repeat: true }).defaultPrevented).toBe(true)
      expect(pressInDialog(key).defaultPrevented).toBe(false)
    }
    expect(test.question()).not.toBeNull()
  })

  it('창을 닫은 키를 떼기 전까지 반복되는 키가 편집기에 들어가지 않는다', () => {
    ask()
    test.answer('지우기')
    test.putCursor('둘')
    const after = test.lines()
    test.press('Enter', { repeat: true })
    test.press('Backspace', { repeat: true })
    expect(test.lines()).toEqual(after)

    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }))
    test.press('Enter', { repeat: true })
    expect(test.lines()).not.toEqual(after)
  })

  it('브라우저가 편집기의 글을 되돌리는 키를 막는다', () => {
    ask()
    const undo = pressInDialog('z', { code: 'KeyZ', ctrlKey: true })
    expect(undo.defaultPrevented).toBe(true)
  })

  it('떠 있는 동안 문서가 바뀌면 닫히고, 들고 있던 편집을 버린다', () => {
    ask()
    test.editor.view.dispatch(test.editor.state.tr.insertText('새 글', 1))
    expect(test.question()).toBeNull()
    expect(test.lines().map(withoutCursor)).toEqual(['새 글[(1)]', '(1) 하나', '(2) 둘'])
  })

  it('떠 있는 동안 다른 지우기가 와도 창을 더 띄우거나 지우지 않는다', () => {
    ask()
    test.press('Delete')
    expect(document.querySelectorAll('dialog')).toHaveLength(1)
    test.answer('취소')
    expect(test.lines().map(withoutCursor)).toEqual(lines.map(withoutCursor))
  })

  it('앞뒤에 입력한 글과 따로 실행 취소된다', () => {
    open('[(1나)]', '(1) ', '가. 하나', '나. |둘')
    test.type('a')
    test.editor.commands.setTextSelection(test.editor.state.selection.from - 1)
    test.press('Backspace')
    test.answer('지우기')
    test.type('b')
    expect(test.lines()).toEqual(['[(??)]', '(1) ', '가. 하나b|a둘'])
    test.undo()
    expect(test.lines().map(withoutCursor)).toEqual(['[(??)]', '(1) ', '가. 하나a둘'])
    test.undo()
    expect(test.lines().map(withoutCursor)).toEqual(['[(1나)]', '(1) ', '가. 하나', '나. a둘'])
  })

  it('선택한 글 위에 (를 입력해서 참조 목록이 열릴 때도 먼저 묻는다', () => {
    open('[(1나)]', '(1) ', '가. (|하나', '나. 둘|셋')
    test.type('(')
    expect(test.question()).not.toBeNull()
    expect(document.querySelector('.reference-popup')).toBeNull()
    test.answer('지우기')
    expect(test.lines()).toEqual(['[(??)]', '(1) ', '가. ((|셋'])
    expect(document.querySelector('.reference-popup')).not.toBeNull()
  })

  it('편집기를 없애면 창도 없어진다', () => {
    ask()
    test.destroy()
    expect(document.querySelector('dialog')).toBeNull()
    open()
  })
})

describe('한글 조합', () => {
  const COMPOSING_KEY = { code: 'KeyG', keyCode: 229 }

  it('여러 줄을 선택하고 조합을 시작하는 키를 누르면 조합하기 전에 묻는다', () => {
    open('[(1나)]', '(1) ', '가. 하|나', '나. 둘|셋')
    expectAsked(
      () => expect(test.press('Process', COMPOSING_KEY)).toBe(true),
      subExample(1),
      '[(??)]',
      '(1) ',
      '가. 하|셋',
    )
  })

  it('키를 거치지 않고 조합이 시작되어도 묻고, 편집기는 조합을 처리하지 않는다', () => {
    open('[(1나)]', '(1) ', '가. 하|나', '나. 둘|셋')
    const send = (type: string) =>
      test.dom.dispatchEvent(new CompositionEvent(type, { bubbles: true, data: 'ㅎ' }))
    expectAsked(
      () => {
        send('compositionstart')
        send('compositionupdate')
        expect(test.editor.view.composing).toBe(false)
      },
      subExample(1),
      '[(??)]',
      '(1) ',
      '가. 하|셋',
    )
  })

  it.each([
    ['한/영 키', { code: 'Lang1', keyCode: 229 }],
    ['Ctrl과 함께 누른 키', { ...COMPOSING_KEY, ctrlKey: true }],
  ])('%s는 글자를 넣지 않으므로 묻지 않는다', (_name, options) => {
    open('[(1나)]', '(1) ', '가. 하|나', '나. 둘|셋')
    test.press('Process', options)
    expect(test.question()).toBeNull()
  })

  it.each([
    ['한 줄 안의 글을 선택했을 때', ['[(1가)]', '(1) ', '가. |하나|']],
    ['참조하지 않는 하위 예문일 때', ['[(1가)]', '(1) ', '가. 하|나', '나. 둘|셋']],
  ])('%s는 묻지 않는다', (_name, lines) => {
    open(...lines)
    expect(test.press('Process', COMPOSING_KEY)).toBe(false)
    expect(test.question()).toBeNull()
    expect(test.lines()).toEqual(lines)
  })

  it('번호를 눌러 선택한 예문은 지워지지 않으므로 묻지 않는다', () => {
    open('[(1)]|', '(1) 하나')
    test.click('(1)')
    test.press('Process', COMPOSING_KEY)
    expect(test.question()).toBeNull()
    expect(test.lines()).toEqual(['[(1)]', '(1) 하나|'])
  })
})

describe('브라우저가 화면을 먼저 바꾸는 편집', () => {
  it('하위 예문과 기호가 화면에서 사라져도 취소하면 화면이 문서와 같아진다', async () => {
    open('[(1나)]', '(1) ', '가. 하나|', '나. 둘', '다. 셋')
    const remove = async () => {
      // 여러 줄을 선택하고 지우면 Chrome은 마지막 줄의 기호까지 없앤다.
      test.marker('다.').remove()
      test.marker('나.').parentElement!.remove()
      // 편집기는 화면이 바뀐 것을 조금 뒤에 읽는다.
      await new Promise((resolve) => setTimeout(resolve))
    }
    const before = test.lines()

    await remove()
    expect(test.question()).toContain('1군데')
    test.answer('취소')
    expect(test.lines()).toEqual(before)
    expect(test.dom.querySelectorAll('.sub-example')).toHaveLength(3)

    await remove()
    test.answer('지우기')
    expect(test.lines()).toEqual(['[(??)]', '(1) ', '가. 하나|', '나. 셋'])
    expect(test.dom.querySelectorAll('.sub-example')).toHaveLength(2)
    test.undo()
    expect(test.lines()).toEqual(before)
  })
})

it('예문과 참조가 500개씩 있어도 입력할 때마다 검사하는 것이 느리지 않다', () => {
  const examples = Array.from({ length: 500 }, (_, i) => [
    `(${i + 1}) 예문 [(${i + 1}가)]`,
    '가. 하위',
  ])
  open('문단|', ...examples.flat())
  const start = performance.now()
  test.type('가'.repeat(50))
  // jsdom은 브라우저보다 느리므로 넉넉하게 잡는다.
  expect((performance.now() - start) / 50).toBeLessThan(100)
  expect(test.question()).toBeNull()
})
