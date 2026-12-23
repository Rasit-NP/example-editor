import { undoDepth } from '@tiptap/pm/history'
import { NodeSelection } from '@tiptap/pm/state'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Source } from '../bibliography/source'
import { putSource, removeSource } from './bibliography'
import { TestEditor } from './testEditor'

const CTRL_SHIFT = { ctrlKey: true, shiftKey: true }
const CTRL = { ctrlKey: true }
const KEY_CODES: Record<string, number> = { Enter: 13, Escape: 27, ArrowUp: 38, ArrowDown: 40, Tab: 9 }

let test: TestEditor

function source(id: string, name: string, year: string, title: string): Source {
  return { id, type: 'book', authors: [{ name, given: '' }], year, title }
}

const SOURCES = [
  source('kim', '김철수', '2010', '사동문'),
  source('kim2', '김철수', '2012', '어순'),
  source('lee', '이영희', '2015', '조사'),
  source('park', '박민수', '2018', '문법'),
]

function open(...lines: string[]) {
  test = new TestEditor(...lines)
  for (const one of SOURCES) putSource(test.editor, one)
  test.dom.focus()
}

const popup = () => document.querySelector<HTMLElement>('.citation-popup')

function input(): HTMLInputElement {
  const element = popup()?.querySelector('input')
  if (!element) throw new Error('인용 목록이 열려 있지 않습니다.')
  return element
}

const openPicker = () => test.press('k', CTRL_SHIFT)
const rows = () => [...popup()!.querySelectorAll<HTMLElement>('[role="option"]')].filter((row) => !row.hidden)
const options = () =>
  rows().map((row) => `${row.getAttribute('aria-selected') === 'true' ? '>' : ''}${row.textContent}`)
const pageFields = () => [
  ...popup()!.querySelectorAll<HTMLInputElement>('.citation-picked input'),
]
const picked = () =>
  [...popup()!.querySelectorAll('.citation-picked span')].map(({ textContent }) => textContent)
const status = () => popup()!.querySelector('[role="status"]')!.textContent
const firstLine = () => test.lines()[0]

function write(element: HTMLInputElement, text: string) {
  element.value = text
  element.dispatchEvent(new InputEvent('input', { bubbles: true }))
}

const search = (text: string) => write(input(), text)

/** 초점이 있는 곳에 keydown을 보낸다. 창이 키를 처리했으면 true를 돌려준다. */
function press(key: string, init: KeyboardEventInit = {}): boolean {
  const options = { key, keyCode: KEY_CODES[key] ?? 0, bubbles: true, cancelable: true, ...init }
  return !document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', options))
}

function click(target: Element, init: MouseEventInit = {}) {
  const options = { bubbles: true, cancelable: true, ...init }
  target.dispatchEvent(new MouseEvent('mousedown', options))
  target.dispatchEvent(new MouseEvent('click', options))
}

function button(label: string, nth = 0): HTMLButtonElement {
  const buttons = [...popup()!.querySelectorAll('button')].filter((one) => !one.hidden)
  const found = buttons.filter(({ textContent }) => textContent === label)[nth]
  if (!found) throw new Error(`[${label}] 버튼이 없습니다.`)
  return found
}

const chooseStyle = (name: string) =>
  [...popup()!.querySelectorAll('label')].find(({ textContent }) => textContent === name)!.click()

/** 문서에서 첫 인용을 눌러서 고른 것처럼 선택한다. */
function selectCitation() {
  const { state, view } = test.editor
  let found = -1
  state.doc.descendants((node, pos) => {
    if (found < 0 && node.type.name === 'citation') found = pos
  })
  view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, found)))
}

afterEach(() => {
  test.dialog()?.remove()
  test.destroy()
  expect(popup()).toBeNull()
  vi.useRealTimers()
})

describe('인용 목록 열기', () => {
  it.each([
    ['본문', ['앞|뒤'], ['앞[김철수(2010)]|뒤']],
    ['예문', ['(1) 앞|뒤'], ['(1) 앞[김철수(2010)]|뒤']],
    ['하위 예문', ['(1) 하나', '가. |'], ['(1) 하나', '가. [김철수(2010)]|']],
  ])('%s에서 Ctrl+Shift+K를 누르고 Enter만 누르면 들어간다', (_name, lines, after) => {
    open(...lines)
    expect(openPicker()).toBe(true)
    expect(document.activeElement).toBe(input())
    press('Enter')
    expect(test.lines()).toEqual(after)
    expect(document.activeElement).toBe(test.dom)
  })

  it('한글 입력 상태의 단축키로도 열리고, Ctrl+K는 참조 목록을 연다', () => {
    open('|', '(1) 하나')
    test.press('ㅏ', { ...CTRL_SHIFT, keyCode: 75, code: 'KeyK' })
    expect(popup()).not.toBeNull()
    press('Escape')
    test.press('k', CTRL)
    expect(popup()).toBeNull()
    expect(document.querySelector('.reference-popup')).not.toBeNull()
    press('Escape')
  })

  it('문헌이 없으면 패널에서 먼저 넣으라고 알리고 본문으로 돌아온다', () => {
    test = new TestEditor('글|')
    openPicker()
    expect(popup()).toBeNull()
    expect(test.question()).toContain('[참고문헌]을 눌러 문헌을 먼저 넣어 주세요')
    test.answer('확인')
    expect(document.activeElement).toBe(test.dom)
    expect(test.lines()).toEqual(['글|'])
  })

  it('조합 중에 누르면 조합하던 글을 지키고 그 뒤에 넣는다', () => {
    vi.useFakeTimers()
    open('|')
    const composition = test.compose('밥')
    const key = { ...CTRL_SHIFT, code: 'KeyK', keyCode: 229, isComposing: true }
    expect(test.press('k', key)).toBe(true)
    expect(popup()).toBeNull()
    composition.end()
    vi.runAllTimers()
    press('Enter')
    expect(test.lines()).toEqual(['밥[김철수(2010)]|'])
  })
})

describe('찾고 고르기', () => {
  it.each([
    ['영희', 'lee'],
    ['2018', 'park'],
    ['어순', 'kim2'],
  ])('저자, 연도, 제목(%s)으로 찾아 Enter로 넣는다', (query, id) => {
    open('|')
    openPicker()
    search(query)
    expect(options()).toHaveLength(1)
    press('Enter')
    expect(test.editor.state.doc.nodeAt(1)!.attrs.cited).toEqual([{ sourceId: id, pages: '' }])
  })

  it('목록의 순서와 모양은 패널과 같고 ↑, ↓로 옮긴다', () => {
    open('|')
    openPicker()
    expect(options()).toEqual([
      '>김철수(2010), 『사동문』.',
      '김철수(2012), 『어순』.',
      '박민수(2018), 『문법』.',
      '이영희(2015), 『조사』.',
    ])
    press('ArrowDown')
    press('ArrowDown')
    press('ArrowUp')
    expect(picked()).toEqual(['김철수(2012), 『어순』.'])
    press('Enter')
    expect(firstLine()).toBe('[김철수(2012)]|')
  })

  it('맞는 문헌이 없으면 알리고 Enter를 눌러도 넣지 않는다', () => {
    open('|')
    openPicker()
    search('없는 말')
    expect(status()).toBe('맞는 문헌이 없습니다.')
    expect(button('넣기').disabled).toBe(true)
    press('Enter')
    press('Enter', CTRL)
    expect(popup()).not.toBeNull()
    press('Escape')
    expect(firstLine()).toBe('|')
  })

  it('검색 칸에서 조합 중에 온 Enter는 넘긴다', () => {
    open('|')
    openPicker()
    search('영희')
    expect(press('Enter', { isComposing: true, keyCode: 229 })).toBe(false)
    expect(popup()).not.toBeNull()
    press('Enter')
    expect(firstLine()).toBe('[이영희(2015)]|')
  })

  it('누르면 바로 들어간다', () => {
    open('앞|')
    openPicker()
    click(rows()[2]!)
    expect(firstLine()).toBe('앞[박민수(2018)]|')
  })

  it('앞뒤의 입력과 따로 한 번에 되돌아간다', () => {
    open('|')
    test.type('앞')
    openPicker()
    press('Enter')
    test.type('은')
    test.undo()
    expect(firstLine()).toBe('앞[김철수(2010)]|')
    test.undo()
    expect(firstLine()).toBe('앞|')
  })

  it('Esc를 누르거나 밖을 누르면 문서와 선택을 그대로 둔다', () => {
    for (const leave of [() => press('Escape'), () => click(document.body)]) {
      open('앞|가운데|뒤')
      const { doc } = test.editor.state
      openPicker()
      search('영희')
      leave()
      expect(popup()).toBeNull()
      expect(test.editor.state.doc).toBe(doc)
      expect(firstLine()).toBe('앞|가운데|뒤')
      test.destroy()
    }
    open('|')
  })
})

describe('여러 문헌', () => {
  it('키보드만으로 찾아서 담고, 쪽수와 모양까지 정해 넣는다', () => {
    open('|')
    openPicker()
    search('영희')
    press('Enter', CTRL)
    expect(input().value).toBe('')
    expect(options()).toHaveLength(4)
    expect(picked()).toEqual(['이영희(2015), 『조사』.'])
    search('사동문')
    expect(picked()).toEqual(['이영희(2015), 『조사』.', '김철수(2010), 『사동문』.'])
    press('Tab')
    expect(document.activeElement).toBe(pageFields()[0])
    press('Tab')
    press('Tab')
    expect(document.activeElement).toBe(pageFields()[1])
    write(pageFields()[1]!, ' 35-37 ')
    press('Tab')
    press('Tab')
    expect((document.activeElement as HTMLInputElement).type).toBe('radio')
    chooseStyle('괄호 속')
    expect(status()).toBe('이렇게 보입니다: (이영희 2015, 김철수 2010: 35-37)')
    press('Enter')
    expect(firstLine()).toBe('[(이영희 2015, 김철수 2010: 35-37)]|')
  })

  it('Tab은 창 안에서 돌고 Shift+Tab은 거꾸로 간다', () => {
    open('|')
    openPicker()
    const stops = Array.from({ length: 4 }, () => {
      press('Tab')
      return document.activeElement
    })
    expect(stops).toEqual([
      pageFields()[0],
      popup()!.querySelector('input:checked'),
      button('넣기'),
      input(),
    ])
    press('Tab', { shiftKey: true })
    expect(document.activeElement).toBe(button('넣기'))
  })

  it('Ctrl+클릭으로 고르거나 빼고, 고른 순서대로 넣는다', () => {
    open('|')
    openPicker()
    click(rows()[3]!, CTRL)
    click(rows()[1]!, CTRL)
    click(rows()[0]!, CTRL)
    expect(picked()).toEqual(['이영희(2015), 『조사』.', '김철수(2012), 『어순』.'])
    press('Enter')
    expect(firstLine()).toBe('[이영희(2015), 김철수(2012)]|')
  })

  it('Shift+클릭과 Shift+↓로 이어진 문헌을 고르고, 되돌아오면 줄어든다', () => {
    open('|')
    openPicker()
    click(rows()[2]!, { shiftKey: true })
    expect(picked()).toHaveLength(3)
    press('ArrowDown', { shiftKey: true })
    expect(picked()).toHaveLength(4)
    press('ArrowUp', { shiftKey: true })
    press('ArrowUp', { shiftKey: true })
    press('Enter')
    expect(firstLine()).toBe('[김철수(2010, 2012)]|')
  })

  it('[빼기]로 빼고, 하나만 남으면 뺄 수 없다', () => {
    open('|')
    openPicker()
    press('Enter', CTRL)
    search('영희')
    button('빼기').click()
    expect(picked()).toEqual(['이영희(2015), 『조사』.'])
    expect(() => button('빼기')).toThrow()
    expect(document.activeElement).toBe(input())
    press('Enter')
    expect(firstLine()).toBe('[이영희(2015)]|')
  })

  it('미리 보기에서 저자와 연도가 같아지는 것까지 구별한다', () => {
    open('|')
    putSource(test.editor, source('same', '김철수', '2010', '피동문'))
    test.cite('kim')
    openPicker()
    search('피동문')
    expect(status()).toBe('이렇게 보입니다: 김철수(2010b)')
    press('Enter')
    expect(firstLine()).toBe('[김철수(2010a)][김철수(2010b)]|')
  })
})

describe('담은 문헌이 있을 때', () => {
  /** 김철수(2012)를 담은 채로 연다. */
  function keepOne() {
    open('|')
    openPicker()
    search('어순')
    press('Enter', CTRL)
  }

  /** 미리 보기에 보인 그대로 들어가는지 본다. */
  function expectInserted(insert: () => void, text: string) {
    expect(status()).toBe(`이렇게 보입니다: ${text}`)
    insert()
    expect(firstLine()).toBe(`[${text}]|`)
  }

  it('검색 칸에 글이 있으면 Enter로 지금 문헌을 마지막에 더해 넣는다', () => {
    keepOne()
    search('영희')
    expectInserted(() => press('Enter'), '김철수(2012), 이영희(2015)')
  })

  it.each([
    ['담은 다음 바로', () => {}],
    [
      '찾다가 검색 칸을 비우고',
      () => {
        search('영희')
        search('')
      },
    ],
  ])('%s Enter를 누르면 첫 항목이 끼어들지 않고 담은 것만 들어간다', (_name, prepare) => {
    keepOne()
    prepare()
    expect(options().filter((option) => option.startsWith('>'))).toEqual(['>김철수(2012), 『어순』.'])
    expectInserted(() => press('Enter'), '김철수(2012)')
  })

  it('검색 칸이 비어 있어도 ↑, ↓로 옮긴 것은 더해 넣는다', () => {
    keepOne()
    press('ArrowDown')
    expectInserted(() => press('Enter'), '김철수(2012), 박민수(2018)')
  })

  it('맞는 문헌이 없는 검색어면 담은 것도 넣지 않는다', () => {
    keepOne()
    search('없는 말')
    press('Enter')
    expect(popup()).not.toBeNull()
    expect(firstLine()).toBe('|')
    press('Escape')
  })

  it('클릭하면 그 문헌을 더해 넣는다', () => {
    keepOne()
    click(rows()[3]!)
    expect(firstLine()).toBe('[김철수(2012), 이영희(2015)]|')
  })

  it.each([
    ['Enter', () => press('Enter')],
    ['클릭', () => click(rows()[0]!)],
  ])('이미 담은 문헌에서 %s해도 두 번 들어가지 않는다', (_name, insert) => {
    keepOne()
    search('어순')
    expectInserted(insert, '김철수(2012)')
  })

  it('담은 문헌에서 Ctrl+Enter를 다시 누르면 빠지고, 누르고 있으면 한 번만 바뀐다', () => {
    keepOne()
    search('영희')
    press('Enter', CTRL)
    press('Enter', { ...CTRL, repeat: true })
    expect(picked()).toEqual(['김철수(2012), 『어순』.', '이영희(2015), 『조사』.'])
    search('어순')
    press('Enter', CTRL)
    expect(input().value).toBe('')
    expect(picked()).toEqual(['이영희(2015), 『조사』.'])
    expectInserted(() => press('Enter'), '이영희(2015)')
  })

  it('하나만 담았다가 빼면 담기 전처럼 지금 문헌 하나만 고른 것이 된다', () => {
    keepOne()
    press('Enter', CTRL)
    expect(options().filter((option) => option.startsWith('>'))).toEqual(['>김철수(2012), 『어순』.'])
    expect(status()).toBe('이렇게 보입니다: 김철수(2012)')
    search('영희')
    expectInserted(() => press('Enter'), '이영희(2015)')
  })

  it('쪽수 칸에서 Ctrl+Enter를 눌러도 쓰던 문헌이 빠지지 않는다', () => {
    keepOne()
    pageFields()[0]!.focus()
    write(pageFields()[0]!, '35')
    press('Enter', CTRL)
    expect(document.activeElement).toBe(input())
    expectInserted(() => press('Enter'), '김철수(2012: 35)')
  })

  it('담는 방법을 목록 안에 알린다', () => {
    open('|')
    openPicker()
    const hint = document.getElementById(input().getAttribute('aria-describedby')!)
    expect(hint?.textContent).toBe('Ctrl+Enter로 여러 문헌 담기')
    press('Escape')
  })
})

describe('넣은 인용 고치기', () => {
  it('가리키던 것과 쪽수, 모양을 고른 채로 열고, 고친 것이 없으면 기록하지 않는다', () => {
    open('|')
    test.cite(['lee:35', 'kim'], 'parenthetical')
    selectCitation()
    const depth = undoDepth(test.editor.state)
    openPicker()
    expect(picked()).toEqual(['이영희(2015), 『조사』.', '김철수(2010), 『사동문』.'])
    expect(pageFields().map(({ value }) => value)).toEqual(['35', ''])
    expect(status()).toBe('이렇게 보입니다: (이영희 2015: 35, 김철수 2010)')
    press('Enter')
    expect(firstLine()).toBe('|[(이영희 2015: 35, 김철수 2010)]|')
    expect(undoDepth(test.editor.state)).toBe(depth)
  })

  it('다른 문헌을 찾으면 바뀌고, 한 번에 되돌아온다', () => {
    open('|')
    test.cite('lee:35')
    selectCitation()
    openPicker()
    search('어순')
    write(pageFields()[0]!, '7')
    chooseStyle('괄호 속')
    button('고치기').click()
    expect(firstLine()).toBe('|[(김철수 2012: 7)]|')
    test.undo()
    expect(firstLine()?.replaceAll('|', '')).toBe('[이영희(2015: 35)]')
  })

  it('굵게가 그대로 남는다', () => {
    open('|')
    test.cite('lee')
    test.editor.chain().setTextSelection({ from: 1, to: 2 }).toggleBold().run()
    selectCitation()
    openPicker()
    write(pageFields()[0]!, '3')
    press('Enter')
    expect(test.dom.querySelector('strong')?.textContent).toBe('이영희(2015: 3)')
  })

  it('지워진 문헌은 남은 것만 고른 채로 열고, 모두 지워졌으면 새로 고를 수 있다', () => {
    open('|')
    test.cite(['lee', 'park'])
    removeSource(test.editor, 'lee')
    selectCitation()
    openPicker()
    expect(picked()).toEqual(['박민수(2018), 『문법』.'])
    press('Escape')
    removeSource(test.editor, 'park')
    expect(firstLine()).toBe('|[(??)]|')
    openPicker()
    press('Enter')
    expect(firstLine()).toBe('|[김철수(2010)]|')
  })
})
