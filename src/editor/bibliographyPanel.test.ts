import { undoDepth } from '@tiptap/pm/history'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_BIBLIOGRAPHY_SETTINGS } from '../bibliography/settings'
import type { Source, SourceType } from '../bibliography/source'
import { getSources, putSource } from './bibliography'
import { createBibliographyPanel, type BibliographyPanel } from './bibliographyPanel'
import { setBibliographySettings } from './citationDisplay'
import { getContent, replaceContent } from './documentContent'
import { TestEditor } from './testEditor'

let test: TestEditor
let element: HTMLElement
let panel: BibliographyPanel

beforeEach(() => {
  test = new TestEditor('글|', '(1) 예문')
  element = document.createElement('aside')
  document.body.append(element)
  panel = createBibliographyPanel(element, test.editor)
})

afterEach(() => {
  test.dialog()?.remove()
  test.destroy()
  element.remove()
})

function source(id: string, name: string, year: string, title: string, more = {}): Source {
  return { id, type: 'book', authors: [{ name, given: '' }], year, title, ...more }
}

function put(...sources: Source[]) {
  for (const one of sources) putSource(test.editor, one)
}

const visible = (selector: string) =>
  [...element.querySelectorAll<HTMLElement>(selector)].filter((one) => !one.closest('[hidden]'))
const items = () => visible('li button[data-id]').map(({ textContent }) => textContent)
const heading = () => element.querySelector('h2')!.textContent
const status = () => visible('[role="status"]')[0]?.textContent
const preview = () => element.querySelector('.source-preview p:last-child')!
const message = () => element.querySelector('[role="alert"]')!.textContent

function button(label: string): HTMLButtonElement {
  const found = visible('button').find(
    (one) => one.textContent === label || one.getAttribute('aria-label') === label,
  )
  if (!found) throw new Error(`[${label}] 버튼이 없습니다.`)
  return found as HTMLButtonElement
}

function press(target: Element, code: string, options: KeyboardEventInit = {}): boolean {
  const init = { key: code, code, bubbles: true, cancelable: true, ...options }
  return !target.dispatchEvent(new KeyboardEvent('keydown', init))
}

/** 칸 이름으로 찾는다. 사람을 쓰는 칸은 `저자 1 성`처럼 쓴다. */
function field(name: string): HTMLInputElement | HTMLSelectElement {
  for (const one of visible('input, select') as HTMLInputElement[]) {
    const label = one.labels?.[0]?.textContent?.replace(' 필수', '')
    if (label === name || one.getAttribute('aria-label') === name) return one
  }
  throw new Error(`${name} 칸이 없습니다.`)
}

const fieldNames = () => visible('.source-row').map((row) => row.firstElementChild!.textContent)

function fill(values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) {
    const one = field(name)
    one.value = value
    one.dispatchEvent(new Event(one instanceof HTMLSelectElement ? 'change' : 'input'))
  }
}

const chooseType = (type: SourceType) => fill({ 종류: type })
const sources = () => getSources(test.editor.state)

/** 창에 물은 다음 일이 이어지기를 기다린다. */
const settle = () => new Promise((resolve) => setTimeout(resolve))

describe('열고 닫기', () => {
  it('처음에는 닫혀 있고, 열면 초점이 패널로, 닫으면 본문으로 간다', async () => {
    const listener = vi.fn()
    panel.onToggle(listener)
    expect(element.hidden).toBe(true)
    await panel.toggle()
    expect(element.hidden).toBe(false)
    expect(document.activeElement).toBe(button('추가'))
    button('닫기').click()
    await settle()
    expect(element.hidden).toBe(true)
    expect(document.activeElement).toBe(test.dom)
    put(source('a', '김철수', '2010', '가'))
    await panel.toggle()
    expect(document.activeElement).toBe(field('참고문헌 찾기'))
    expect(listener.mock.calls).toEqual([[true], [false], [true]])
  })

  it('열고 닫아도 문서, 선택, 실행 취소 기록이 그대로다', async () => {
    const { state } = test.editor
    await panel.toggle()
    await panel.toggle()
    expect(test.editor.state.doc).toBe(state.doc)
    expect(test.editor.state.selection.eq(state.selection)).toBe(true)
    expect(undoDepth(test.editor.state)).toBe(undoDepth(state))
  })
})

describe('목록', () => {
  beforeEach(() => panel.toggle())

  it('정한 모양과 순서로 보이고 외국 책의 제목은 기울임꼴이다', () => {
    expect(status()).toContain('아직 넣은 문헌이 없습니다')
    put(
      source('c', 'Kay', '1981', 'Title', { type: 'foreignBook' }),
      source('b', '이영희', '2012', '나'),
      source('a', '김철수', '2010', '가'),
    )
    expect(items()).toEqual([
      '김철수(2010), 『가』.',
      '이영희(2012), 『나』.',
      'Kay. (1981), Title.',
    ])
    expect(element.querySelector('li i')!.textContent).toBe('Title')
    expect(status()).toContain('고치거나 지울 수 있습니다')
  })

  it('찾기 칸에 쓰면 좁혀지고, 맞는 것이 없으면 알린다', () => {
    put(source('a', '김철수', '2010', '가'), source('b', '이영희', '2012', '나'))
    fill({ '참고문헌 찾기': '영희' })
    expect(items()).toEqual(['이영희(2012), 『나』.'])
    fill({ '참고문헌 찾기': '박' })
    expect(items()).toEqual([])
    expect(status()).toBe('맞는 문헌이 없습니다.')
  })

  it('↑, ↓로 찾기 칸과 문헌 사이를 옮겨 다닌다', () => {
    put(source('a', '김철수', '2010', '가'), source('b', '이영희', '2012', '나'))
    const search = field('참고문헌 찾기')
    const [first, second] = visible('li button[data-id]')
    search.focus()
    press(document.activeElement!, 'ArrowDown')
    expect(document.activeElement).toBe(first)
    press(document.activeElement!, 'ArrowDown')
    press(document.activeElement!, 'ArrowDown')
    expect(document.activeElement).toBe(second)
    press(document.activeElement!, 'ArrowUp')
    press(document.activeElement!, 'ArrowUp')
    expect(document.activeElement).toBe(search)
  })

  it('다른 문서로 바뀌면 그 문서의 문헌을 보여 준다', () => {
    const empty = getContent(test.editor)
    put(source('a', '김철수', '2010', '가'))
    fill({ '참고문헌 찾기': '김' })
    button('김철수(2010), 『가』.').click()
    fill({ 제목: '쓰던 것' })
    replaceContent(test.editor, empty)
    expect(heading()).toBe('참고문헌')
    expect(items()).toEqual([])
    expect(field('참고문헌 찾기').value).toBe('')
  })
})

describe('넣기', () => {
  beforeEach(async () => {
    await panel.toggle()
    button('추가').click()
  })

  it('채우는 동안 미리 보여 주고, 넣으면 목록에 나온다', () => {
    expect(heading()).toBe('문헌 추가')
    expect(document.activeElement).toBe(field('종류'))
    chooseType('article')
    fill({ '저자 1 이름': '김민국', 연도: '2017', 제목: '제목' })
    expect(preview().textContent).toBe('김민국(2017), 「제목」.')
    fill({ 학술지: '국어학', '권과 호': '81', 학회: '국어학회', 쪽: '145-189' })
    const text = '김민국(2017), 「제목」, 『국어학』 81, 국어학회, 145-189.'
    expect(preview().textContent).toBe(text)
    expect(sources()).toEqual([])

    button('추가').click()
    expect(heading()).toBe('참고문헌')
    expect(items()).toEqual([text])
    expect(sources()).toEqual([
      {
        id: expect.any(String),
        type: 'article',
        authors: [{ name: '김민국', given: '' }],
        year: '2017',
        title: '제목',
        journal: '국어학',
        volume: '81',
        society: '국어학회',
        pages: '145-189',
      },
    ])
    expect(document.activeElement).toBe(button('추가'))
    expect(test.lines()).toEqual(['글|', '(1) 예문'])
    // 이어서 넣을 때는 같은 종류로 시작한다.
    button('추가').click()
    expect(field('종류').value).toBe('article')
    expect(field('제목').value).toBe('')
  })

  it.each<[SourceType, string[]]>([
    ['book', ['저자 필수', '연도 필수', '제목 필수', '출판사']],
    ['database', ['저자(기관) 필수', '연도', '제목 필수', '주소', '검색일']],
    ['translation', ['저자 필수', '연도 필수', '옮긴이', '제목 필수', '출판사']],
    [
      'foreignChapter',
      [
        '저자 필수',
        '연도 필수',
        '글 제목 필수',
        '엮은이',
        '책 제목',
        '쪽',
        '출판지',
        '출판사',
      ],
    ],
  ])('%s에 필요한 칸만 보인다', (type, names) => {
    chooseType(type)
    expect(fieldNames()).toEqual(['종류', ...names])
  })

  it('종류를 바꿔도 이미 쓴 값이 남는다', () => {
    chooseType('article')
    fill({ '저자 1 이름': 'Coleman', 연도: '1981', 제목: 'Title', 학술지: 'Language', 학회: 'LSA' })
    chooseType('foreignArticle')
    expect(field('저자 1 성').value).toBe('Coleman')
    fill({ '저자 1 이름': 'Linda' })
    expect(preview().textContent).toBe('Coleman, Linda. (1981), Title. Language.')
    chooseType('book')
    expect(preview().textContent).toBe('Coleman(1981), 『Title』.')
    chooseType('article')
    expect(preview().textContent).toBe('Coleman(1981), 「Title」, 『Language』, LSA.')
  })

  it('저자와 엮은이를 더하고 뺀다', () => {
    chooseType('chapter')
    fill({ '저자 1 이름': '김철수', 연도: '2010', '글 제목': '가' })
    button('저자 더하기').click()
    expect(document.activeElement).toBe(field('저자 2 이름'))
    fill({ '저자 2 이름': '이영희' })
    button('저자 더하기').click()
    fill({ '저자 3 이름': '박민수' })
    button('엮은이 더하기').click()
    fill({ '엮은이 1 이름': '가', '엮은이 2 이름': '나' })
    expect(preview().textContent).toBe('김철수·이영희·박민수(2010), 「가」, 가·나 편.')
    button('저자 2 빼기').click()
    expect(preview().textContent).toBe('김철수·박민수(2010), 「가」, 가·나 편.')
    expect(field('저자 2 이름').value).toBe('박민수')
  })

  it('꼭 필요한 칸이 비면 넣지 않고 알린 다음 그 칸으로 간다', () => {
    fill({ 연도: '출판 예정' })
    button('추가').click()
    expect(sources()).toEqual([])
    expect(message()).toBe('꼭 필요한 칸이 비어 있습니다: 저자, 제목')
    expect(document.activeElement).toBe(field('저자 1 이름'))
    expect(field('저자 1 이름').getAttribute('aria-invalid')).toBe('true')
    fill({ '저자 1 이름': '김철수' })
    expect(message()).toBe('꼭 필요한 칸이 비어 있습니다: 제목')
    fill({ 제목: '가' })
    expect(message()).toBe('')
    button('추가').click()
    expect(items()).toEqual(['김철수(출판 예정), 『가』.'])
  })

  it('외국 저자의 성을 비우고 이름만 쓰면 넣지 않고 알린다', () => {
    chooseType('foreignBook')
    fill({ '저자 1 이름': 'Paul', 연도: '2010', 제목: 'Title' })
    button('추가').click()
    expect(sources()).toEqual([])
    expect(message()).toContain('성 칸에 써 주세요')
    expect(document.activeElement).toBe(field('저자 1 성'))
  })

  it('찾기로 좁혀 둔 목록에 없는 문헌을 넣으면 찾기를 비우고 보여 준다', async () => {
    button('취소').click()
    await settle()
    fill({ '참고문헌 찾기': '없는 말' })
    button('추가').click()
    fill({ '저자 1 이름': '김철수', 연도: '2010', 제목: '가' })
    button('추가').click()
    expect(items()).toEqual(['김철수(2010), 『가』.'])
    expect(field('참고문헌 찾기').value).toBe('')
  })
})

describe('고치고 지우기', () => {
  beforeEach(async () => {
    put(source('a', '김철수', '2010', '가'), source('b', '이영희', '2012', '나'))
    await panel.toggle()
    button('김철수(2010), 『가』.').click()
  })

  it('고치면 id는 그대로이고 실행 취소로 되돌아온다', () => {
    expect(heading()).toBe('문헌 고치기')
    expect(field('저자 1 이름').value).toBe('김철수')
    expect(document.activeElement).toBe(field('저자 1 이름'))
    fill({ 제목: '고침', 출판사: '출판사' })
    button('고치기').click()
    expect(items()[0]).toBe('김철수(2010), 『고침』, 출판사.')
    expect(sources()[0]!.id).toBe('a')
    expect(document.activeElement).toBe(button('김철수(2010), 『고침』, 출판사.'))
    test.undo()
    expect(items()[0]).toBe('김철수(2010), 『가』.')
  })

  it('고친 것이 없으면 실행 취소 기록에 남기지 않는다', () => {
    const depth = undoDepth(test.editor.state)
    button('고치기').click()
    expect(heading()).toBe('참고문헌')
    expect(undoDepth(test.editor.state)).toBe(depth)
  })

  it('지울 때 묻지 않고, 바로 Ctrl+Z로 되돌리고 Ctrl+Y나 Ctrl+Shift+Z로 다시 지운다', () => {
    button('지우기').click()
    expect(test.dialog()).toBeNull()
    expect(items()).toEqual(['이영희(2012), 『나』.'])
    expect(status()).toContain('Ctrl+Z')
    expect(document.activeElement).toBe(button('이영희(2012), 『나』.'))
    expect(press(document.activeElement!, 'KeyZ', { ctrlKey: true })).toBe(true)
    expect(items()).toHaveLength(2)
    press(document.activeElement!, 'KeyY', { ctrlKey: true })
    expect(items()).toHaveLength(1)
    press(document.activeElement!, 'KeyZ', { ctrlKey: true })
    press(document.activeElement!, 'KeyZ', { ctrlKey: true, shiftKey: true })
    expect(items()).toHaveLength(1)
  })

  it('칸이나 찾기 칸에서 누른 Ctrl+Z는 문서를 되돌리지 않는다', async () => {
    const { doc } = test.editor.state
    expect(press(field('제목'), 'KeyZ', { ctrlKey: true })).toBe(true)
    const undo = new InputEvent('beforeinput', {
      inputType: 'historyUndo',
      bubbles: true,
      cancelable: true,
    })
    expect(field('제목').dispatchEvent(undo)).toBe(false)
    button('취소').click()
    await settle()
    expect(press(field('참고문헌 찾기'), 'KeyZ', { ctrlKey: true })).toBe(true)
    expect(test.editor.state.doc).toBe(doc)
  })

  it('칸을 열어 둔 채 본문에서 되돌리면, 고친 것이 없을 때만 되돌아온 내용으로 바뀐다', () => {
    put(source('a', '김철수', '2010', '새로'))
    expect(field('제목').value).toBe('새로')
    fill({ 제목: '쓰던 것' })
    test.undo()
    expect(field('제목').value).toBe('쓰던 것')
    // 고치던 문헌이 없어졌어도 쓰던 것을 넣을 수 있다.
    test.undo()
    test.undo()
    expect(sources()).toEqual([])
    button('고치기').click()
    expect(items()).toEqual(['김철수(2010), 『쓰던 것』.'])
  })
})

describe('인용', () => {
  const lines = () => test.lines().map((line) => line.replaceAll('|', ''))
  /** 문헌마다 목록에 들어가는지와 [목록에 넣기]의 상태. 고를 것이 없으면 '늘'이다. */
  const marks = () =>
    visible('li').map((one) => {
      const mark = one.querySelector('input')
      const isListed = !one.classList.contains('unlisted')
      expect(isListed).toBe(mark?.checked ?? true)
      return mark ? (mark.checked ? '켬' : '끔') : '늘'
    })
  const markOf = (id: string) => element.querySelector<HTMLInputElement>(`li input[data-id=${id}]`)!
  const citeButton = (nth: number) =>
    visible('li button').filter(({ textContent }) => textContent === '인용')[nth]!

  beforeEach(async () => {
    put(
      source('sa', '김철수', '2010', '사동문'),
      source('pi', '김철수', '2010', '피동문'),
      source('lee', '이영희', '2015', '조사'),
    )
    await panel.toggle()
  })

  it('[인용]을 누르면 마지막 커서 자리에 문장 속 모양으로 들어가고 초점이 본문으로 간다', async () => {
    test.putCursor('예문', 1)
    citeButton(2).focus()
    citeButton(2).click()
    await settle()
    expect(test.lines()).toEqual(['글', '(1) 예[이영희(2015)]|문'])
    expect(document.activeElement).toBe(test.dom)
    test.undo()
    expect(test.lines()).toEqual(['글', '(1) 예|문'])
  })

  it('인용하지 않은 문헌만 목록에 넣을지 고르고, 저자와 연도가 같은 문헌은 본문과 같게 구별한다', () => {
    expect(marks()).toEqual(['끔', '끔', '끔'])
    test.cite('pi')
    expect(marks()).toEqual(['끔', '늘', '끔'])
    expect(items()[1]).toBe('김철수(2010), 『피동문』.')
    test.cite('sa')
    expect(marks()).toEqual(['늘', '늘', '끔'])
    expect(items().slice(0, 2)).toEqual(['김철수(2010a), 『사동문』.', '김철수(2010b), 『피동문』.'])
    fill({ '참고문헌 찾기': '2010b' })
    expect(items()).toEqual(['김철수(2010b), 『피동문』.'])
  })

  it('[목록에 넣기]를 켜면 목록에 들어가고 구별에도 들며, 실행 취소와 고치기에도 표시가 맞는다', () => {
    test.cite('pi')
    expect(status()).toContain('[전체 복사]의 참고문헌 목록에 들어가지 않습니다')
    markOf('sa').focus()
    markOf('sa').click()
    expect(marks()).toEqual(['켬', '늘', '끔'])
    expect(document.activeElement).toBe(markOf('sa'))
    expect(items().slice(0, 2)).toEqual(['김철수(2010a), 『사동문』.', '김철수(2010b), 『피동문』.'])
    expect(lines()[0]).toBe('글[김철수(2010b)]')
    expect(sources().find(({ id }) => id === 'sa')!.alwaysListed).toBe(true)

    button('김철수(2010a), 『사동문』.').click()
    fill({ 제목: '사동사' })
    button('고치기').click()
    expect(marks()).toEqual(['켬', '늘', '끔'])

    test.undo()
    test.undo()
    expect(marks()).toEqual(['끔', '늘', '끔'])
    expect(items()[0]).toBe('김철수(2010), 『사동문』.')
    test.redo()
    expect(marks()).toEqual(['켬', '늘', '끔'])

    // 인용했다가 없애도 켜 둔 표시는 남고, 다시 끌 수 있다.
    test.cite('sa')
    expect(marks()[0]).toBe('늘')
    test.undo()
    expect(marks()[0]).toBe('켬')
    markOf('sa').click()
    expect(marks()[0]).toBe('끔')
    expect('alwaysListed' in sources().find(({ id }) => id === 'sa')!).toBe(false)
  })

  it('사전·말뭉치·웹 자료는 인용하지 않아도 늘 들어가고, 모두 들어가면 흐린 문헌을 설명하지 않는다', () => {
    put(source('dic', '국립국어원', '2020', '사전', { type: 'database' }))
    expect(marks()[0]).toBe('늘')
    for (const id of ['sa', 'pi', 'lee']) markOf(id).click()
    expect(status()).not.toContain('흐린 문헌')
  })

  it('설정을 바꾸면 목록과 쓰고 있는 칸의 미리 보기가 바로 바뀐다', () => {
    const { citation } = DEFAULT_BIBLIOGRAPHY_SETTINGS
    setBibliographySettings(test.editor, { citation, sourceTemplates: { book: '{저자}: {제목}' } })
    expect(items()).toEqual(['김철수: 사동문', '김철수: 피동문', '이영희: 조사'])
    button('이영희: 조사').click()
    fill({ 제목: '어미' })
    setBibliographySettings(test.editor, DEFAULT_BIBLIOGRAPHY_SETTINGS)
    expect(preview().textContent).toBe('이영희(2015), 『어미』.')
    expect(field('제목').value).toBe('어미')
  })

  it('인용 중인 문헌을 지우면 묻고, 지우면 구별이 없어지며, 되돌리면 묻지 않고 모두 돌아온다', async () => {
    test.cite('sa')
    test.cite('pi')
    button('김철수(2010b), 『피동문』.').click()
    button('지우기').click()
    expect(test.question()).toBe(
      '지우려는 문헌을 인용한 곳이 1군데 있습니다. 지우면 그 인용은 (??)로 표시됩니다.',
    )
    test.answer('취소')
    await settle()
    expect(sources()).toHaveLength(3)
    expect(heading()).toBe('문헌 고치기')

    button('지우기').click()
    test.answer('지우기')
    await settle()
    expect(lines()[0]).toBe('글[김철수(2010)][(??)]')
    expect(items()).toEqual(['김철수(2010), 『사동문』.', '이영희(2015), 『조사』.'])
    press(document.activeElement!, 'KeyZ', { ctrlKey: true })
    expect(test.dialog()).toBeNull()
    expect(lines()[0]).toBe('글[김철수(2010a)][김철수(2010b)]')
    expect(items()[1]).toBe('김철수(2010b), 『피동문』.')
  })

  it('여러 문헌을 가리키는 인용에서는 그 문헌만 빠진다고 알린다', () => {
    test.cite(['sa', 'lee'], 'parenthetical')
    button('이영희(2015), 『조사』.').click()
    button('지우기').click()
    expect(test.question()).toContain('지우면 그 인용에서 빠지고, 남은 것만 표시됩니다.')
    test.answer('지우기')
    expect(lines()[0]).toBe('글[(김철수 2010)]')
  })

  it('쓰던 칸은 본문에 인용을 넣어도 그대로다', () => {
    button('김철수(2010), 『사동문』.').click()
    fill({ 제목: '쓰던 것' })
    test.cite('pi')
    expect(field('제목').value).toBe('쓰던 것')
  })
})

describe('쓰던 문헌', () => {
  const beforeUnload = () => {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented
  }

  beforeEach(async () => {
    await panel.toggle()
    button('추가').click()
    fill({ 제목: '쓰던 것' })
  })

  it.each([
    ['[닫기]', () => button('닫기').click()],
    ['도구 모음의 버튼', () => void panel.toggle()],
    ['[취소]', () => button('취소').click()],
    ['Esc', () => press(field('제목'), 'Escape')],
  ])('%s로 그만두면 묻고, 취소하면 쓰던 칸으로 돌아간다', async (_name, leave) => {
    field('제목').focus()
    leave()
    expect(test.question()).toContain('쓰던 것은 사라집니다')
    test.answer('취소')
    await settle()
    expect(field('제목').value).toBe('쓰던 것')
    expect(document.activeElement).toBe(field('제목'))
    leave()
    ;[...test.dialog()!.querySelectorAll('button')][0]!.click()
    await settle()
    expect(element.querySelector('form')).toBeNull()
    expect(sources()).toEqual([])
  })

  it('다른 파일을 열기 전에 묻고, 버리지 않으면 false다', async () => {
    const answered = panel.confirmOpen()
    expect(test.question()).toContain('다른 파일을 열면')
    test.answer('취소')
    expect(await answered).toBe(false)
    expect(field('제목').value).toBe('쓰던 것')
  })

  it('쓰던 것이 있을 때만 창을 닫기 전에 경고한다', async () => {
    expect(beforeUnload()).toBe(true)
    fill({ 제목: ' ' })
    expect(beforeUnload()).toBe(false)
    button('취소').click()
    await settle()
    expect(test.dialog()).toBeNull()
    expect(heading()).toBe('참고문헌')
  })

  it('다른 종류의 칸에 쓴 것도 쓰던 것으로 본다', () => {
    fill({ 제목: '', 출판사: '출판사' })
    chooseType('article')
    expect(beforeUnload()).toBe(true)
  })
})
