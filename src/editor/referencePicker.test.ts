import { AllSelection, NodeSelection } from '@tiptap/pm/state'
import { undoDepth } from '@tiptap/pm/history'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_NUMBERING_SETTINGS, type NumberingSettings } from '../numbering/numbering'
import { setNumberingSettings } from './exampleNumbering'
import { TestEditor } from './testEditor'
import { createToolbar } from './toolbar'

const CTRL = { ctrlKey: true }
const KEY_CODES: Record<string, number> = { Enter: 13, Escape: 27, ArrowUp: 38, ArrowDown: 40, Tab: 9 }

let test: TestEditor

function open(...lines: string[]) {
  test = new TestEditor(...lines)
  test.dom.focus()
}

/** 예문이 `count`개이고 본문에 커서가 있는 문서 */
function openMany(count: number) {
  open('|', ...Array.from({ length: count }, (_, i) => `(${i + 1}) 예문`))
}

function popup(): HTMLElement | null {
  return document.querySelector('.reference-popup')
}

function input(): HTMLInputElement {
  const element = popup()?.querySelector('input')
  if (!element) throw new Error('참조 목록이 열려 있지 않습니다.')
  return element
}

/** 목록에 보이는 항목. 선택된 항목에는 `>`를 붙인다. */
function options(): string[] {
  return [...(popup()?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])]
    .filter((row) => !row.hidden)
    .map((row) => {
      const text = [...row.children].map(({ textContent }) => textContent).join(' ')
      return row.getAttribute('aria-selected') === 'true' ? `>${text}` : text
    })
}

function selectedOption(): string | undefined {
  return options().find((option) => option.startsWith('>'))
}

function search(text: string) {
  input().value = text
  input().dispatchEvent(new InputEvent('input', { bubbles: true }))
}

/** 검색 칸에 keydown을 보낸다. 목록이 키를 처리했으면 true를 돌려준다. */
function press(key: string, init: KeyboardEventInit = {}): boolean {
  return !input().dispatchEvent(
    new KeyboardEvent('keydown', {
      key,
      keyCode: KEY_CODES[key] ?? 0,
      bubbles: true,
      cancelable: true,
      ...init,
    }),
  )
}

function mouse(target: Element, type: 'mousedown' | 'click'): boolean {
  return !target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }))
}

afterEach(() => {
  test.destroy()
  expect(popup()).toBeNull()
  vi.useRealTimers()
})

describe('참조 목록 열기', () => {
  it.each([
    ['본문', ['앞|뒤', '(1) 하나'], ['앞[(1)]|뒤', '(1) 하나']],
    ['예문', ['(1) 앞|뒤'], ['(1) 앞[(1)]|뒤']],
    ['하위 예문', ['(1) 하나', '가. |'], ['(1) 하나', '가. [(1)]|']],
  ])('%s에서 ((를 입력하거나 Ctrl+K를 누르면 열리고 검색 칸에 초점이 간다', (_name, lines, after) => {
    for (const start of [() => test.type('(('), () => expect(test.press('k', CTRL)).toBe(true)]) {
      open(...lines)
      start()
      expect(document.activeElement).toBe(input())
      press('Enter')
      expect(test.lines()).toEqual(after)
      expect(document.activeElement).toBe(test.dom)
      test.destroy()
    }
    open('|')
  })

  it('[참조] 버튼으로 연다', () => {
    open('문단|', '(1) 하나')
    const toolbar = document.createElement('div')
    createToolbar(toolbar, test.editor)
    const button = [...toolbar.querySelectorAll('button')].find(
      ({ textContent }) => textContent === '참조',
    )
    button!.click()
    expect(document.activeElement).toBe(input())
    press('Enter')
    expect(test.lines()[0]).toBe('문단[(1)]|')
  })

  it('한글 입력 상태의 Ctrl+K로도 연다', () => {
    open('|', '(1) 하나')
    test.press('ㅏ', { ...CTRL, keyCode: 75, code: 'KeyK' })
    expect(popup()).not.toBeNull()
  })

  it('괄호 하나나 떨어져 있는 괄호로는 열리지 않는다', () => {
    open('|', '(1) 하나')
    test.type('(가(나')
    expect(popup()).toBeNull()
    expect(test.lines()[0]).toBe('(가(나|')
  })

  it('붙여넣기, 실행 취소, 커서 옮기기로는 열리지 않는다', () => {
    open('|', '(1) 하나')
    test.editor.view.pasteText('((', new Event('paste') as ClipboardEvent)
    expect(test.lines()[0]).toBe('((|')
    test.editor.commands.setTextSelection(1)
    test.editor.commands.setTextSelection(3)
    test.undo()
    test.redo()
    expect(test.lines()[0]).toContain('((')
    expect(popup()).toBeNull()
  })
})

describe('참조 목록', () => {
  it('모든 예문과 하위 예문을 문서 순서대로 번호와 글로 보여 준다', () => {
    open('|본문', '(1) 하나/둘', '가. [(2)]와 같다', '문단', '(2) ', '가. ')
    test.press('k', CTRL)
    expect(options()).toEqual([
      '>(1) 하나 둘',
      '가. (2)와 같다 (1가)',
      '(2) (내용 없음)',
      '가. (내용 없음) (2가)',
    ])
  })

  it.each([
    ['본문에서는 바로 앞의 예문', ['(1) 하나', '(2) 둘', '가. 둘', '문단', '|', '(3) 셋'], '>(2) 둘'],
    ['예문 안에서는 그 앞의 예문', ['(1) 하나', '(2) 둘', '가. 가|나', '(3) 셋'], '>(1) 하나'],
    ['앞에 예문이 없으면 첫 항목', ['|', '(1) 하나', '(2) 둘'], '>(1) 하나'],
  ])('처음에는 %s이 선택되어 있다', (_name, lines, expected) => {
    open(...lines)
    test.type('((')
    expect(selectedOption()).toBe(expected)
  })

  it('예문이 없으면 없다고 알리고 Enter를 눌러도 넣지 않는다', () => {
    open('|')
    test.type('((')
    expect(popup()?.querySelector('[role="status"]')?.textContent).toBe('예문이 없습니다.')
    expect(press('Enter')).toBe(true)
    expect(popup()).not.toBeNull()
    expect(test.lines()).toEqual(['((|'])
  })

  it('검색 칸과 목록에 ARIA 역할과 상태를 단다', () => {
    open('|', '(1) 하나', '(2) 둘')
    test.type('((')
    const list = popup()?.querySelector('[role="listbox"]')
    expect(input().getAttribute('role')).toBe('combobox')
    expect(input().getAttribute('aria-controls')).toBe(list?.id)
    expect(input().getAttribute('aria-expanded')).toBe('true')
    press('ArrowDown')
    const active = document.getElementById(input().getAttribute('aria-activedescendant') ?? '')
    expect(active?.textContent).toContain('(2)')
    search('없는 글')
    expect(input().getAttribute('aria-expanded')).toBe('false')
    expect(input().hasAttribute('aria-activedescendant')).toBe(false)
  })
})

describe('참조 검색', () => {
  it.each([
    ['((', () => test.type('((')],
    ['Ctrl+K', () => test.press('k', CTRL)],
  ])('%s → 87 → Enter만으로 (87)을 넣는다', (_name, start) => {
    openMany(100)
    start()
    search('87')
    press('Enter')
    expect(test.lines()[0]).toBe('[(87)]|')
  })

  it('3을 입력하면 (13)이나 (30)이 아니라 (3)을 선택한다', () => {
    open(
      ...['|', '(1) 3번 글', '(2) 둘', '(3) 셋', '가. 하나'],
      ...Array.from({ length: 30 }, (_, i) => `(${i + 4}) 예문`),
    )
    test.type('((')
    search('3')
    expect(options().slice(0, 4)).toEqual(['(1) 3번 글', '>(3) 셋', '가. 하나 (3가)', '(30) 예문'])
    press('Enter')
    expect(test.lines()[0]).toBe('[(3)]|')
  })

  it.each(['2나', '(2나)', ' 2 나 '])('하위 예문의 번호 %s로 고른다', (query) => {
    open('|', '(1) 2나', '(2) ', '가. 하나', '나. 둘')
    test.type('((')
    search(query)
    expect(selectedOption()).toBe('>나. 둘 (2나)')
  })

  it('예문에 쓴 글로 좁히고 하위 예문이 어느 예문의 것인지 보여 준다', () => {
    open('|', '(1) 철수가 잔다', '가. 영희가 ABC', '(2) 영희가 간다')
    test.type('((')
    search('영희가')
    expect(options()).toEqual(['>가. 영희가 ABC (1가)', '(2) 영희가 간다'])
    search('abc')
    expect(options()).toEqual(['>가. 영희가 ABC (1가)'])
    search('')
    expect(options()).toHaveLength(3)
  })

  it('맞는 항목이 없으면 알리고 Enter를 눌러도 넣지 않는다', () => {
    open('|', '(1) 하나')
    test.type('((')
    search('99')
    expect(options()).toEqual([])
    expect(popup()?.querySelector('[role="status"]')?.textContent).toBe('맞는 예문이 없습니다.')
    press('Enter')
    press('ArrowDown')
    expect(test.lines()[0]).toBe('((|')
    expect(popup()).not.toBeNull()
  })

  it('괄호만 입력하면 번호로 보지 않는다', () => {
    open('|', '(1) 하나')
    test.type('((')
    search('(')
    expect(options()).toEqual([])
  })
})

describe('참조 고르기', () => {
  it('↑, ↓로 옮기고 양 끝에서는 멈춘다', () => {
    open('|', '(1) 하나', '(2) 둘')
    test.type('((')
    press('ArrowUp')
    expect(selectedOption()).toBe('>(1) 하나')
    press('ArrowDown')
    press('ArrowDown')
    expect(selectedOption()).toBe('>(2) 둘')
    press('Enter')
    expect(test.lines()[0]).toBe('[(2)]|')
  })

  it('클릭으로 고르고, 누르는 동안 초점은 검색 칸에 남는다', () => {
    open('|', '(1) 하나', '가. 둘')
    test.type('((')
    const text = popup()!.querySelectorAll('[role="option"]')[1]!.lastElementChild!
    expect(mouse(text, 'mousedown')).toBe(true)
    mouse(text, 'click')
    expect(test.lines()[0]).toBe('[(1가)]|')
    expect(document.activeElement).toBe(test.dom)
  })

  it.each([
    ['((', () => test.type('(('), '앞((|뒤'],
    ['Ctrl+K', () => test.press('k', CTRL), '앞|뒤'],
  ])('%s로 넣은 참조는 앞뒤의 입력과 따로 한 번에 되돌아간다', (_name, start, undone) => {
    open('|뒤', '(1) 하나')
    test.type('앞')
    start()
    press('Enter')
    test.type('은')
    expect(test.lines()[0]).toBe('앞[(1)]은|뒤')
    test.undo()
    expect(test.lines()[0]?.replace('|', '')).toBe('앞[(1)]뒤')
    test.undo()
    expect(test.lines()[0]).toBe(undone)
    expect(popup()).toBeNull()
    test.redo()
    expect(test.lines()[0]?.replace('|', '')).toBe('앞[(1)]뒤')
  })

  it('선택한 글은 지우지 않고 그 끝에 넣는다', () => {
    open('앞|가운데|뒤', '(1) 하나')
    test.press('k', CTRL)
    press('Enter')
    expect(test.lines()[0]).toBe('앞가운데[(1)]|뒤')
  })

  it('전체를 선택했으면 마지막 글의 끝에 넣는다', () => {
    open('문단', '(1) 하|나')
    const { state, view } = test.editor
    view.dispatch(state.tr.setSelection(new AllSelection(state.doc)))
    test.press('k', CTRL)
    press('Enter')
    expect(test.lines()).toEqual(['문단', '(1) 하나[(1)]|'])
  })

  it('둘레의 서식을 이어 간다', () => {
    open('|굵게|', '(1) 하나')
    test.editor.commands.toggleBold()
    test.editor.commands.setTextSelection(3)
    test.type('((')
    press('Enter')
    test.type('는')
    expect(test.dom.querySelector('strong')?.textContent).toBe('굵게(1)는')
  })
})

describe('참조 넣기 취소', () => {
  it('((로 열었으면 Esc를 눌러도 ((와 검색 칸의 글이 남고 다시 열리지 않는다', () => {
    open('앞|뒤', '(1) 하나')
    test.type('((')
    search('8 가')
    press('Escape')
    expect(popup()).toBeNull()
    expect(test.lines()[0]).toBe('앞((8 가|뒤')
    expect(document.activeElement).toBe(test.dom)
    test.type('나')
    expect(test.lines()[0]).toBe('앞((8 가나|뒤')
    test.editor.commands.setTextSelection(4)
    expect(popup()).toBeNull()
  })

  it('Ctrl+K로 열었으면 문서와 선택한 글을 그대로 둔다', () => {
    const lines = ['앞|가운데|뒤', '(1) 하나']
    open(...lines)
    test.press('k', CTRL)
    search('87')
    press('Escape')
    expect(test.lines()).toEqual(lines)
    expect(document.activeElement).toBe(test.dom)
  })

  it('목록 밖을 누르면 Esc와 같이 닫힌다', () => {
    open('앞|', '(1) 하나')
    test.type('((')
    search('87')
    mouse(input(), 'mousedown')
    expect(popup()).not.toBeNull()
    mouse(document.body, 'mousedown')
    expect(popup()).toBeNull()
    expect(test.lines()[0]).toBe('앞((87|')
  })

  it('Tab과 Ctrl+K를 눌러도 초점이 검색 칸에 남는다', () => {
    open('|', '(1) 하나')
    test.type('((')
    expect(press('Tab')).toBe(true)
    expect(press('k', CTRL)).toBe(true)
    expect(document.activeElement).toBe(input())
  })
})

describe('열려 있는 동안 문서가 바뀔 때', () => {
  it('목록을 새로 채우고 넣을 자리를 따라간다', () => {
    open('|', '(1) 하나')
    test.type('((')
    const { state, view } = test.editor
    view.dispatch(state.tr.insertText('앞', 1))
    const example = view.state.doc.lastChild!
    view.dispatch(view.state.tr.insert(view.state.doc.content.size, example))
    expect(options()).toEqual(['>(1) 하나', '(2) 하나'])
    press('Enter')
    expect(test.lines()[0]).toBe('앞[(1)]|')
  })

  it('((가 지워지면 닫는다', () => {
    open('|', '(1) 하나')
    test.type('((')
    test.editor.view.dispatch(test.editor.state.tr.delete(2, 3))
    expect(popup()).toBeNull()
  })
})

describe('한글 조합과 참조 목록', () => {
  it.each(['Enter', 'Process'])(
    '검색 칸에서 조합 중에 온 키(%s)는 넘기고, 끝난 뒤의 키로 한 번만 고른다',
    (key) => {
      const composing = { isComposing: true, keyCode: 229 }
      open('|', '(1) ', '가. 하나', '나. 둘')
      test.type('((')
      search('1ㄱ')
      search('1가')
      expect(press(key, composing)).toBe(false)
      expect(popup()).not.toBeNull()
      // 조합이 끝날 때 같은 글로 다시 온다.
      search('1가')
      press('Enter')
      expect(test.lines()[0]).toBe('[(1가)]|')
    },
  )

  it('조합 중의 ↓는 넘기고, 화살표로 고른 항목을 조합이 끝날 때 잃지 않는다', () => {
    open('|', '(1) 가나', '(2) 가다', '(3) 가라')
    test.type('((')
    search('가')
    press('ArrowDown', { isComposing: true, keyCode: 229 })
    expect(selectedOption()).toBe('>(1) 가나')
    press('ArrowDown')
    search('가')
    expect(selectedOption()).toBe('>(2) 가다')
  })

  it('편집기에서 조합 중에 누른 Ctrl+K는 조합이 끝난 뒤에 연다', () => {
    vi.useFakeTimers()
    open('|', '(1) 하나')
    const composition = test.compose('밥')
    // 막지 않으면 Chrome이 주소 표시줄로 간다.
    expect(test.press('k', { ...CTRL, code: 'KeyK', keyCode: 229, isComposing: true })).toBe(true)
    expect(popup()).toBeNull()
    composition.end()
    vi.runAllTimers()
    press('Enter')
    expect(test.lines()[0]).toBe('밥[(1)]|')
  })

  it('조합으로 들어온 ((는 조합이 끝난 뒤에 연다', () => {
    vi.useFakeTimers()
    open('|', '(1) 하나')
    const composition = test.compose('((')
    expect(popup()).toBeNull()
    composition.end()
    vi.runAllTimers()
    press('Enter')
    expect(test.lines()[0]).toBe('[(1)]|')
  })
})

describe('예문이 많은 문서', () => {
  it('예문 500개와 참조 500개에서도 번호로 바로 고르고 모든 참조를 맞춘다', () => {
    open(
      '|',
      ...Array.from({ length: 500 }, (_, i) => [`(${i + 1}) 예문`, `본문 [(${i + 1})]`]).flat(),
    )
    test.type('((')
    search('499')
    press('Enter')
    test.press('Enter', CTRL)
    const references = [...test.dom.querySelectorAll('.reference')].map((dom) => dom.textContent)
    expect(references).toHaveLength(501)
    expect(references[0]).toBe('(500)')
    expect(references.slice(1)).toEqual(Array.from({ length: 500 }, (_, i) => `(${i + 2})`))
  })
})

describe('표기 설정을 바꾼 참조 목록', () => {
  const change = (settings: Partial<NumberingSettings>) =>
    setNumberingSettings(test.editor, { ...DEFAULT_NUMBERING_SETTINGS, ...settings })

  it('열려 있는 동안 바꿔도 새 표기로 보인다', () => {
    open('|', '(1) 하나', '가. 둘')
    test.press('k', CTRL)
    change({ labelScheme: 'consonant', subExampleReferenceFormat: '({n}){s}' })
    expect(options()).toEqual(['>(1) 하나', 'ㄱ. 둘 (1)ㄱ'])
  })

  it.each(['2가', '(2가)', '(2)가', '(2-가)', '2-가'])(
    '형식이 달라도 번호 %s로 찾는다',
    (query) => {
      open('|', '(1) 하나', '가. 둘', '(2) 셋', '가. 넷', '나. 다섯')
      change({
        exampleFormat: '[{n}]',
        subExampleFormat: '({s})',
        subExampleReferenceFormat: '({n}-{s})',
      })
      test.press('k', CTRL)
      search(query)
      expect(options()).toEqual(['>(가) 넷 (2-가)'])
      press('Enter')
      expect(test.lines()[0]).toBe('[(2-가)]|')
    },
  )
})

describe('번호로 여러 개 넣기', () => {
  /** 예문 (1)~(6). (1)에는 하위 예문 가~마가 있다. */
  const LINES = [
    '|',
    '(1) 하나',
    ...['가', '나', '다', '라', '마'].map((label) => `${label}. ${label}`),
    ...['둘', '셋', '넷', '다섯', '여섯'].map((text, i) => `(${i + 2}) ${text}`),
  ]

  function status(): string | null | undefined {
    return popup()?.querySelector('[role="status"]')?.textContent
  }

  it.each([
    ['3~5', '[(3)~(5)]|'],
    ['(3)~(5)', '[(3)~(5)]|'],
    ['3,4', '[(3), (4)]|'],
    ['2, 4, 6', '[(2), (4), (6)]|'],
    ['1가~다', '[(1가~다)]|'],
    ['1가,나', '[(1가, 나)]|'],
    ['1가, 나', '[(1가, 나)]|'],
    ['1가~다, 마', '[(1가~다, 마)]|'],
    ['1가~1다', '[(1가~다)]|'],
    ['(1-가)~(1-다)', '[(1가~다)]|'],
    ['1가, 2~3', '[(1가), (2), (3)]|'],
    ['2~3, 1가', '[(1가), (2), (3)]|'],
    ['5~6, 3', '[(3), (5), (6)]|'],
    ['1, 가', '[(1), (1가)]|'],
    ['3~5, 4', '[(3)~(5)]|'],
    ['3,', '[(3)]|'],
  ])('%s를 입력하고 Enter를 누르면 %s를 넣는다', (query, expected) => {
    open(...LINES)
    test.press('k', CTRL)
    search(query)
    press('Enter')
    expect(test.lines()[0]).toBe(expected)
    expect(popup()).toBeNull()
  })

  it('고른 것만 목록에 모두 선택해서 보여 주고, 넣을 참조를 미리 알린다', () => {
    open(...LINES)
    test.press('k', CTRL)
    search('1가~다, 마')
    expect(options()).toEqual(['>가. 가 (1가)', '>나. 나 (1나)', '>다. 다 (1다)', '>마. 마 (1마)'])
    expect(status()).toBe('Enter를 누르면 넣습니다: (1가~다, 마)')
    press('ArrowDown')
    expect(options()).toHaveLength(4)
    search('3')
    expect(options().filter((option) => option.startsWith('>'))).toEqual(['>(3) 셋'])
    expect(popup()?.querySelector<HTMLElement>('[role="status"]')?.hidden).toBe(true)
  })

  it.each([
    ['거꾸로 된 범위', '5~3'],
    ['하나뿐인 범위', '3~3'],
    ['없는 번호', '3~9'],
    ['없는 번호를 쉼표로', '3, 9'],
    ['없는 기호', '1가~하'],
    ['다른 예문에 걸친 하위 예문 범위', '1가~2나'],
    ['예문과 하위 예문의 범위', '1~2가'],
    ['범위만 쓴 기호', '1가~'],
    ['~가 둘', '1~3~5'],
  ])('%s(%s)는 없는 번호처럼 다루고 Enter를 눌러도 넣지 않는다', (_name, query) => {
    open(...LINES)
    test.type('((')
    search(query)
    expect(options()).toEqual([])
    expect(status()).toBe('맞는 예문이 없습니다.')
    press('Enter')
    expect(test.lines()[0]).toBe('((|')
    expect(popup()).not.toBeNull()
  })

  it('번호로 여럿을 고른 채 목록을 누르면 누른 것 하나를 넣는다', () => {
    open(...LINES)
    test.press('k', CTRL)
    search('3~5')
    const rows = popup()!.querySelectorAll<HTMLElement>('[role="option"]:not([hidden])')
    mouse(rows[1]!, 'click')
    expect(test.lines()[0]).toBe('[(4)]|')
  })

  it('번호로 시작하지 않으면 쉼표가 있어도 글로 찾는다', () => {
    open('|', '(1) 철수, 영희', '(2) 둘')
    test.press('k', CTRL)
    search('철수, 영')
    expect(options()).toEqual(['>(1) 철수, 영희'])
  })

  it('표기 설정에 따라 보이고, 조사는 마지막 번호나 기호에 맞춘다', () => {
    open(...LINES)
    setNumberingSettings(test.editor, { ...DEFAULT_NUMBERING_SETTINGS, rangeSymbol: '–' })
    test.press('k', CTRL)
    search('1가,나')
    expect(status()).toBe('Enter를 누르면 넣습니다: (1가, 나)')
    press('Enter')
    test.type('은 ')
    test.press('k', CTRL)
    search('2~4')
    press('Enter')
    test.type('는 ')
    expect(test.lines()[0]).toBe('[(1가, 나)]는 [(2)–(4)]는 |')
    const format = { exampleReferenceFormat: '[{n}]' }
    setNumberingSettings(test.editor, { ...DEFAULT_NUMBERING_SETTINGS, ...format })
    expect(test.lines()[0]).toBe('[(1가, 나)]는 [[2]~[4]]는 |')
  })
})

/** 예문 (1)~(6). (1)에는 하위 예문 가~마가 있다. */
const MANY = [
  '|',
  '(1) 하나',
  ...['가', '나', '다', '라', '마'].map((label) => `${label}. ${label}`),
  ...['둘', '셋', '넷', '다섯', '여섯'].map((text, i) => `(${i + 2}) ${text}`),
]

function status(): string | null | undefined {
  const message = popup()?.querySelector<HTMLElement>('[role="status"]')
  return message?.hidden ? null : message?.textContent
}

/** 목록에서 번호나 기호가 `marker`인 항목을 누른다. */
function clickOption(marker: string, init: MouseEventInit = {}) {
  const rows = [...(popup()?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])]
  const row = rows.find((one) => !one.hidden && one.firstElementChild?.textContent === marker)
  if (!row) throw new Error(`${marker} 항목이 없습니다.`)
  row.lastElementChild!.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, ...init }),
  )
}

function picked(): string[] {
  return options()
    .filter((option) => option.startsWith('>'))
    .map((option) => option.slice(1))
}

const SHIFT = { shiftKey: true }

describe('목록에서 여러 개 고르기', () => {
  it('Ctrl+클릭으로 더하거나 빼고, 검색 칸에 번호를 보여 주며, Enter로 넣는다', () => {
    open(...MANY)
    test.press('k', CTRL)
    expect(picked()).toEqual(['(1) 하나'])
    clickOption('(3)', CTRL)
    expect(picked()).toEqual(['(1) 하나', '(3) 셋'])
    expect(input().value).toBe('1, 3')
    expect(status()).toBe('Enter를 누르면 넣습니다: (1), (3)')
    expect(popup()).not.toBeNull()
    clickOption('(4)', CTRL)
    clickOption('(5)', CTRL)
    expect(input().value).toBe('1, 3~5')
    clickOption('(1)', CTRL)
    expect(input().value).toBe('3~5')
    expect(options()).toHaveLength(11)
    press('Enter')
    expect(test.lines()[0]).toBe('[(3)~(5)]|')
    expect(popup()).toBeNull()
  })

  it('하나만 남으면 검색 칸이 원래 검색어로 돌아가고, 하나뿐인 것은 빼지 않는다', () => {
    open(...MANY)
    test.press('k', CTRL)
    search('셋')
    expect(picked()).toEqual(['(3) 셋'])
    clickOption('(3)', CTRL)
    expect(picked()).toEqual(['(3) 셋'])
    search('')
    clickOption('(4)', CTRL)
    expect(input().value).toBe('1, 4')
    clickOption('(1)', CTRL)
    expect(input().value).toBe('')
    expect(picked()).toEqual(['(4) 넷'])
    expect(status()).toBeNull()
    press('Enter')
    expect(test.lines()[0]).toBe('[(4)]|')
  })

  it('예문과 하위 예문을 섞어 고를 수 있다', () => {
    open(...MANY)
    test.press('k', CTRL)
    clickOption('가.', CTRL)
    clickOption('라.', CTRL)
    clickOption('(2)', CTRL)
    expect(input().value).toBe('1, 1가, 라, 2')
    expect(status()).toBe('Enter를 누르면 넣습니다: (1), (1가, 라), (2)')
    press('Enter')
    expect(test.lines()[0]).toBe('[(1), (1가, 라), (2)]|')
  })

  it('Shift+클릭은 처음 고른 것과 같은 종류만 범위로 고른다', () => {
    open(...MANY)
    test.press('k', CTRL)
    clickOption('(4)', SHIFT)
    expect(picked()).toEqual(['(1) 하나', '(2) 둘', '(3) 셋', '(4) 넷'])
    expect(input().value).toBe('1~4')
    clickOption('(2)', SHIFT)
    expect(input().value).toBe('1, 2')
    press('Escape')
    test.press('k', CTRL)
    press('ArrowDown')
    press('ArrowDown')
    expect(picked()).toEqual(['나. 나 (1나)'])
    clickOption('라.', SHIFT)
    expect(input().value).toBe('1나~라')
    press('Enter')
    expect(test.lines()[0]).toBe('[(1나~라)]|')
  })

  it('Shift+↑, ↓로 넓히거나 줄이고, ↑, ↓만 누르면 하나로 돌아간다', () => {
    open(...MANY)
    test.press('k', CTRL)
    press('ArrowDown', SHIFT)
    expect(picked()).toEqual(['(1) 하나', '(2) 둘'])
    press('ArrowDown', SHIFT)
    press('ArrowDown', SHIFT)
    expect(input().value).toBe('1~4')
    press('ArrowUp', SHIFT)
    expect(input().value).toBe('1~3')
    press('ArrowDown')
    expect(picked()).toEqual(['(4) 넷'])
    expect(input().value).toBe('')
    press('ArrowUp', SHIFT)
    press('ArrowUp', SHIFT)
    expect(input().value).toBe('2~4')
    press('Enter')
    expect(test.lines()[0]).toBe('[(2)~(4)]|')
  })

  it('Shift+↑, ↓는 하위 예문끼리도 넓히고, 끝에서는 멈춘다', () => {
    open(...MANY)
    test.press('k', CTRL)
    search('1라')
    press('ArrowDown', SHIFT)
    expect(picked()).toEqual(['라. 라 (1라)'])
    search('')
    for (let i = 0; i < 4; i++) press('ArrowDown')
    press('ArrowDown', SHIFT)
    press('ArrowDown', SHIFT)
    expect(input().value).toBe('1라, 마')
  })

  it('고른 뒤에 번호를 입력하면 고른 것이 입력에 맞춰진다', () => {
    open(...MANY)
    test.press('k', CTRL)
    clickOption('(3)', CTRL)
    search('2~3')
    expect(options()).toEqual(['>(2) 둘', '>(3) 셋'])
    press('Enter')
    expect(test.lines()[0]).toBe('[(2), (3)]|')
  })

  it('번호로 고른 목록에서도 Ctrl+클릭으로 빼고, 하나가 남으면 그 번호로 찾는다', () => {
    open(...MANY)
    test.press('k', CTRL)
    search('3~5')
    clickOption('(4)', CTRL)
    expect(input().value).toBe('3, 5')
    expect(options()).toEqual(['>(3) 셋', '(4) 넷', '>(5) 다섯'])
    expect(status()).toBe('Enter를 누르면 넣습니다: (3), (5)')
    clickOption('(3)', CTRL)
    expect(input().value).toBe('5')
    expect(selectedOption()).toBe('>(5) 다섯')
    press('Enter')
    expect(test.lines()[0]).toBe('[(5)]|')
  })

  it('여러 개를 고른 채 수식 키 없이 누르면 누른 것 하나를 넣는다', () => {
    open(...MANY)
    test.press('k', CTRL)
    clickOption('(3)', CTRL)
    clickOption('(5)')
    expect(test.lines()[0]).toBe('[(5)]|')
  })

  it('목록에 여러 개를 고를 수 있다고 알린다', () => {
    open(...MANY)
    test.press('k', CTRL)
    expect(popup()?.querySelector('[role="listbox"]')?.getAttribute('aria-multiselectable')).toBe(
      'true',
    )
  })
})

/** 문서에서 `nth`번째 참조를 선택한다. 참조를 클릭하거나 방향키로 고른 것과 같다. */
function selectReference(nth = 0) {
  const found: number[] = []
  test.editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'reference') found.push(pos)
  })
  const { state, view } = test.editor
  view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, found[nth]!)))
}

describe('이미 넣은 참조 고치기', () => {
  it('참조를 고르고 Ctrl+K를 누르면 가리키는 것을 고른 채로 열고, Enter로 그 참조만 바꾼다', () => {
    open('앞 [(1가)+(1나)+(1다)]는 뒤|', ...MANY.slice(1))
    selectReference()
    test.press('k', CTRL)
    expect(input().value).toBe('1가~다')
    expect([input().selectionStart, input().selectionEnd]).toEqual([0, 4])
    expect(picked()).toEqual(['가. 가 (1가)', '나. 나 (1나)', '다. 다 (1다)'])
    expect(options()).toHaveLength(11)
    clickOption('마.', CTRL)
    expect(input().value).toBe('1가~다, 마')
    press('Enter')
    expect(test.lines()[0]).toBe('앞 |[(1가~다, 마)]|는 뒤')
    expect(popup()).toBeNull()
  })

  it('[참조] 버튼으로도 고친다', () => {
    open('[(2)]|', ...MANY.slice(1))
    selectReference()
    const toolbar = document.createElement('div')
    createToolbar(toolbar, test.editor)
    const button = [...toolbar.querySelectorAll('button')].find(
      ({ textContent }) => textContent === '참조',
    )
    button!.click()
    expect(input().value).toBe('2')
    search('4')
    press('Enter')
    expect(test.lines()[0]).toBe('|[(4)]|')
  })

  it('글자 모양을 그대로 두고 조사를 맞추며, 실행 취소 한 번에 돌아온다', () => {
    open('[(2)]는 뒤|', ...MANY.slice(1))
    test.editor.commands.selectAll()
    test.editor.commands.setTextSelection({ from: 1, to: 6 })
    test.editor.commands.toggleBold()
    selectReference()
    test.press('k', CTRL)
    search('3')
    press('Enter')
    expect(test.lines()[0]).toBe('|[(3)]|은 뒤')
    const reference = test.editor.state.doc.nodeAt(1)!
    expect(reference.marks.map(({ type }) => type.name)).toEqual(['bold'])
    expect(test.dom.querySelector('strong')?.textContent).toBe('(3)은 뒤')
    test.undo()
    expect(test.lines()[0]?.replaceAll('|', '')).toBe('[(2)]는 뒤')
    test.redo()
    expect(test.lines()[0]?.replaceAll('|', '')).toBe('[(3)]은 뒤')
  })

  it('Esc로 닫으면 참조는 그대로다', () => {
    open('[(2)]는|', ...MANY.slice(1))
    selectReference()
    const depth = undoDepth(test.editor.state)
    test.press('k', CTRL)
    search('4')
    press('Escape')
    expect(popup()).toBeNull()
    expect(test.lines()[0]).toBe('|[(2)]|는')
    expect(undoDepth(test.editor.state)).toBe(depth)
  })

  it('같은 것을 그대로 고르면 아무것도 바꾸지 않는다', () => {
    open('[(2)]는|', ...MANY.slice(1))
    selectReference()
    const depth = undoDepth(test.editor.state)
    test.press('k', CTRL)
    press('Enter')
    expect(popup()).toBeNull()
    expect(test.lines()[0]).toBe('|[(2)]|는')
    expect(undoDepth(test.editor.state)).toBe(depth)
  })

  it('지워져서 빠진 것은 고칠 때 함께 사라지고, 오류 참조는 빈 검색 칸으로 열려 새로 고르면 풀린다', () => {
    open('[(2)+(9)] [(9)]|', ...MANY.slice(1))
    selectReference()
    test.press('k', CTRL)
    expect(input().value).toBe('2')
    press('Enter')
    expect(test.editor.state.doc.nodeAt(1)?.attrs.targetIds).toHaveLength(1)

    selectReference(1)
    expect(test.lines()[0]).toBe('[(2)] |[(??)]|')
    test.press('k', CTRL)
    expect(input().value).toBe('')
    search('3')
    press('Enter')
    expect(test.lines()[0]).toBe('[(2)] |[(3)]|')
  })

  it('참조 바로 뒤에 커서만 있으면 Ctrl+K로 새 참조를 넣는다', () => {
    open('[(2)]|', ...MANY.slice(1))
    test.press('k', CTRL)
    expect(input().value).toBe('')
    search('4')
    press('Enter')
    expect(test.lines()[0]).toBe('[(2)][(4)]|')
  })

})
