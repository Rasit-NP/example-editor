import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CitationSettings } from '../bibliography/settings'
import type { Source } from '../bibliography/source'
import { DEFAULT_TEMPLATES } from '../bibliography/template'
import { DEFAULT_NUMBERING_SETTINGS } from '../numbering/numbering'
import { DEFAULT_DOCUMENT_SETTINGS } from '../storage/documentSettings'
import { putSource } from './bibliography'
import { getBibliographySettings } from './citationDisplay'
import { getNumberingSettings } from './exampleNumbering'
import { TestEditor } from './testEditor'
import { createToolbar } from './toolbar'

const LINES = ['본|문 [(1)] [(1나)] [(9)]', '(1) 예문', '가. 하나', '나. 둘']

let test: TestEditor
let toolbar: HTMLElement
const onChooseSettings = vi.fn()

beforeEach(() => {
  onChooseSettings.mockClear()
  test = new TestEditor(...LINES)
  toolbar = document.createElement('div')
  document.body.append(toolbar)
  createToolbar(toolbar, test.editor, { onChooseSettings })
  openDialog()
})

afterEach(() => {
  if (test.dialog()) close()
  test.destroy()
  toolbar.remove()
})

function openDialog() {
  ;[...toolbar.querySelectorAll('button')].find(({ textContent }) => textContent === '설정')!.click()
}

function close() {
  test.dialog()!.querySelector<HTMLElement>('.settings-buttons button')!.click()
}

/** 이름이 `name`인 줄의 목록, 직접 입력하는 칸, 그 아래의 안내 */
function row(name: string) {
  const label = [...test.dialog()!.querySelectorAll('label')].find(
    ({ textContent }) => textContent === name,
  )!
  const element = label.parentElement!
  return {
    select: element.querySelector('select')!,
    input: element.querySelector('input')!,
    custom: element.querySelector<HTMLElement>('.settings-custom')!,
    message: element.querySelector('p')!,
    area: element.querySelector('textarea')!,
  }
}

function options(name: string): string[] {
  return [...row(name).select.options].map(({ text }) => text)
}

function pick(name: string, text: string) {
  const { select } = row(name)
  select.value = [...select.options].find((option) => option.text === text)!.value
  select.dispatchEvent(new Event('change', { bubbles: true }))
}

function enter(name: string, format: string) {
  const { input: field, area } = row(name)
  const input = area ?? field
  input.value = format
  input.dispatchEvent(new InputEvent('input', { bubbles: true }))
}

function press(target: HTMLElement, key: string, options: KeyboardEventInit = {}): boolean {
  const init = { key, bubbles: true, cancelable: true, ...options }
  return !target.dispatchEvent(new KeyboardEvent('keydown', init))
}

describe('설정 창', () => {
  it('기호 체계를 바꾸면 문서와 창의 보기가 바로 바뀐다', () => {
    expect(options('하위 예문 참조')).toEqual(['(1가)', '(1)가', '(1-가)', '직접 입력'])
    pick('하위 예문 기호 체계', '자음 (ㄱ, ㄴ, ㄷ)')
    expect(test.lines()).toEqual(['본|문 [(1)] [(1ㄴ)] [(??)]', '(1) 예문', 'ㄱ. 하나', 'ㄴ. 둘'])
    expect(options('하위 예문 참조')).toEqual(['(1ㄱ)', '(1)ㄱ', '(1-ㄱ)', '직접 입력'])
    expect(toolbar.lastElementChild?.textContent).toBe('오류 1개')
  })

  it('보기에서 형식을 고르면 바로 바뀌고 고른 설정을 알린다', () => {
    pick('하위 예문 참조', '(1)가')
    expect(test.lines()[0]).toBe('본|문 [(1)] [(1)나] [(??)]')
    expect(onChooseSettings.mock.calls).toEqual([
      [
        {
          ...DEFAULT_DOCUMENT_SETTINGS,
          numbering: { ...DEFAULT_NUMBERING_SETTINGS, subExampleReferenceFormat: '({n}){s}' },
        },
      ],
    ])
  })

  it('직접 입력한 형식은 Enter를 눌러야 반영된다', () => {
    expect(row('예문 참조').custom.hidden).toBe(true)
    pick('예문 참조', '직접 입력')
    const { custom, input, message } = row('예문 참조')
    expect(custom.hidden).toBe(false)
    expect(input.value).toBe('({n})')
    expect(document.activeElement).toBe(input)

    enter('예문 참조', '예문 {n}')
    expect(message.textContent).toBe('이렇게 보입니다: 예문 1')
    press(input, 'Enter', { isComposing: true })
    expect(test.lines()).toEqual(LINES_WITH_BROKEN)
    press(input, 'Enter')
    expect(test.lines()[0]).toBe('본|문 [예문 1] [(1나)] [(??)]')
  })

  it('직접 입력한 형식은 [닫기]를 누르느라 칸을 벗어나도 반영되고, 다시 열면 그대로 보인다', () => {
    pick('예문 번호', '직접 입력')
    enter('예문 번호', '<{n}>')
    row('예문 번호').input.blur()
    close()
    expect(test.lines()[1]).toBe('<1> 예문')

    openDialog()
    expect(row('예문 번호').select.selectedOptions[0]?.text).toBe('직접 입력')
    expect(row('예문 번호').input.value).toBe('<{n}>')
  })

  it.each([
    ['예문 번호', '()', '{n}이 없어서'],
    ['예문 참조', '({s})', '{n}이 없어서'],
    ['하위 예문 기호', '', '{s}가 없어서'],
    ['하위 예문 참조', '({n})', '{s}가 없어서'],
  ])('%s에 %s를 입력하면 이유를 알리고 적용하지 않는다', (name, format, reason) => {
    pick(name, '직접 입력')
    enter(name, format)
    const { input, message } = row(name)
    expect(message.textContent).toContain(reason)
    expect(input.getAttribute('aria-invalid')).toBe('true')

    press(input, 'Enter')
    input.blur()
    close()
    expect(test.lines()).toEqual(LINES_WITH_BROKEN)
    expect(getNumberingSettings(test.editor.state)).toEqual(DEFAULT_NUMBERING_SETTINGS)
    expect(onChooseSettings).not.toHaveBeenCalled()
  })

  it('Esc로 닫으면 입력하던 형식을 버리고 편집기로 돌아간다', () => {
    pick('예문 번호', '직접 입력')
    enter('예문 번호', '[{n}]')
    test.dialog()!.dispatchEvent(new Event('cancel'))
    expect(test.dialog()).toBeNull()
    expect(test.lines()).toEqual(LINES_WITH_BROKEN)
    expect(document.activeElement).toBe(test.dom)
  })

  it('창에서 Ctrl+Z를 눌러도 편집기의 글이 되돌아가지 않게 막는다', () => {
    const { input, select } = row('예문 번호')
    for (const target of [input, select]) {
      expect(press(target, 'z', { code: 'KeyZ', ctrlKey: true })).toBe(true)
    }
    expect(press(input, 'Backspace', { repeat: true })).toBe(false)
  })
})

const LINES_WITH_BROKEN = LINES.map((line) => line.replace('(9)', '(??)'))

describe('묶음·범위 참조의 설정', () => {
  /** 본문 맨 앞에 (1)의 가, 나를 가리키는 참조를 넣는다. */
  function insertPair() {
    const [, first, second] = test.ids()
    const { state, view } = test.editor
    view.dispatch(state.tr.insert(1, state.schema.nodes.reference!.create({ targetIds: [first!, second!] })))
  }

  it('보기에 지금의 설정으로 어떻게 보이는지 보여 준다', () => {
    expect(options('범위 기호')).toEqual(['(3)~(5)', '(3)-(5)', '직접 입력'])
    expect(options('묶음 사이')).toEqual(['(1가, 다)', '(1가,다)', '직접 입력'])
    expect(options('이어진 두 개')).toEqual(['묶음 (1가, 나)', '범위 (1가~나)'])
    expect(row('이어진 두 개').select.value).toBe('list')
  })

  it('이어진 두 개를 범위로 고르면 문서에 바로 반영하고 고른 설정을 알린다', () => {
    insertPair()
    expect(test.lines()[0]).toBe('[(1가, 나)]본|문 [(1)] [(1나)] [(??)]')
    pick('이어진 두 개', '범위 (1가~나)')
    expect(test.lines()[0]).toBe('[(1가~나)]본|문 [(1)] [(1나)] [(??)]')
    expect(onChooseSettings.mock.calls).toEqual([
      [
        {
          ...DEFAULT_DOCUMENT_SETTINGS,
          numbering: { ...DEFAULT_NUMBERING_SETTINGS, pairStyle: 'range' },
        },
      ],
    ])
  })

  it('범위 기호를 바꾸면 다른 보기의 미리 보기도 바뀐다', () => {
    pick('범위 기호', '(3)-(5)')
    expect(options('이어진 두 개')).toEqual(['묶음 (1가, 나)', '범위 (1가-나)'])
    pick('하위 예문 기호 체계', '로마자 (a, b, c)')
    expect(options('묶음 사이')).toEqual(['(1a, c)', '(1a,c)', '직접 입력'])
  })

  it('묶음 사이를 직접 입력하고, 비우면 이유를 알리고 적용하지 않는다', () => {
    insertPair()
    pick('이어진 두 개', '범위 (1가~나)')
    pick('묶음 사이', '직접 입력')
    enter('묶음 사이', '')
    const { input, message } = row('묶음 사이')
    expect(message.textContent).toContain('비워 둘 수 없습니다')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    press(input, 'Enter')
    expect(getNumberingSettings(test.editor.state).listSeparator).toBe(', ')

    enter('묶음 사이', ' / ')
    expect(message.textContent).toBe('이렇게 보입니다: (1가 / 다)')
    press(input, 'Enter')
    expect(getNumberingSettings(test.editor.state).listSeparator).toBe(' / ')
    expect(options('이어진 두 개')).toEqual(['묶음 (1가 / 나)', '범위 (1가~나)'])
  })

  it('범위 기호를 직접 입력해 바꾼다', () => {
    insertPair()
    pick('이어진 두 개', '범위 (1가~나)')
    pick('범위 기호', '직접 입력')
    enter('범위 기호', '–')
    expect(row('범위 기호').message.textContent).toBe('이렇게 보입니다: (3)–(5)')
    press(row('범위 기호').input, 'Enter')
    expect(test.lines()[0]).toBe('[(1가–나)]본|문 [(1)] [(1나)] [(??)]')
  })
})

const tabs = () => [...test.dialog()!.querySelectorAll<HTMLElement>('[role=tab]')]
const shownTab = () => tabs().find((tab) => tab.getAttribute('aria-selected') === 'true')!
const openTab = (name: string) => tabs().find(({ textContent }) => textContent === name)!.click()
const shownNames = () =>
  [...test.dialog()!.querySelectorAll('label')]
    .filter((label) => !label.closest('[hidden]'))
    .map(({ textContent }) => textContent)

function author(...names: string[]) {
  return names.map((name) => ({ name, given: '' }))
}

const book = (id: string, authors: string[], year: string): Source => ({
  id,
  type: 'book',
  authors: author(...authors),
  year,
  title: id,
})

describe('설정의 갈래', () => {
  it('예문과 참조부터 보여 주고, 누르거나 화살표 키로 옮기면 그 갈래만 보인다', () => {
    expect(tabs().map(({ textContent }) => textContent)).toEqual([
      '예문과 참조',
      '본문 인용',
      '참고문헌 목록',
    ])
    expect(document.activeElement).toBe(row('하위 예문 기호 체계').select)
    expect(shownNames()).toHaveLength(8)

    openTab('본문 인용')
    expect(shownNames()).toEqual([
      '저자와 연도 사이',
      '쪽수 앞',
      '여러 문헌 사이',
      '국내 저자 사이',
      '국내 저자 셋 이상',
      '외국 저자 사이',
      '외국 저자 셋 이상',
    ])
    press(shownTab(), 'ArrowRight')
    expect(shownNames()).toEqual(['문헌의 종류', '목록의 틀'])
    expect(document.activeElement).toBe(shownTab())
    press(shownTab(), 'ArrowRight')
    expect(shownTab().textContent).toBe('예문과 참조')
    press(shownTab(), 'ArrowLeft')
    expect(shownTab().textContent).toBe('참고문헌 목록')
  })
})

describe('본문 인용의 설정', () => {
  const citation = () => getBibliographySettings(test.editor.state).citation

  beforeEach(() => {
    putSource(test.editor, book('가', ['김철수'], '2010'))
    putSource(test.editor, book('나', ['이영희'], '2015'))
    test.cite(['가', '나'], 'parenthetical')
    openTab('본문 인용')
  })

  it.each<[string, keyof CitationSettings, string[]]>([
    ['저자와 연도 사이', 'authorYearJoiner', ['(김철수 2010)', '(김철수, 2010)']],
    [
      '쪽수 앞',
      'pagesJoiner',
      ['(김철수 2010: 35)', '(김철수 2010:35)', '(김철수 2010, 35)'],
    ],
    [
      '여러 문헌 사이',
      'sourceJoiner',
      ['(김철수 2010, 이영희 2015)', '(김철수 2010; 이영희 2015)'],
    ],
    ['국내 저자 사이', 'domesticAuthorJoiner', ['(김철수·이영희 2010)', '(김철수, 이영희 2010)']],
    ['국내 저자 셋 이상', 'domesticOthers', ['(김철수 외 2010)', '(김철수 등 2010)']],
    ['외국 저자 사이', 'foreignAuthorJoiner', ['(Coleman & Kay 1981)', '(Coleman and Kay 1981)']],
    ['외국 저자 셋 이상', 'foreignOthers', ['(Coleman et al. 1981)', '(Coleman 외 1981)']],
  ])('[%s]의 보기를 미리 보여 주고, 고르거나 되돌리면 바로 바뀐다', (name, key, shown) => {
    const initial = citation()[key]
    expect(options(name)).toEqual([...shown, '직접 입력'])
    expect(row(name).select.selectedIndex).toBe(0)
    pick(name, shown[1]!)
    expect(citation()[key]).not.toBe(initial)
    expect(onChooseSettings).toHaveBeenCalledTimes(1)
    pick(name, shown[0]!)
    expect(citation()).toEqual(DEFAULT_DOCUMENT_SETTINGS.bibliography.citation)
  })

  it('고르면 본문과 다른 줄의 보기가 함께 바뀌고 실행 취소 기록에는 남지 않는다', () => {
    const { doc } = test.editor.state
    pick('저자와 연도 사이', '(김철수, 2010)')
    pick('여러 문헌 사이', '(김철수, 2010; 이영희, 2015)')
    expect(test.lines()[0]).toContain('[(김철수, 2010; 이영희, 2015)]')
    expect(options('쪽수 앞')[0]).toBe('(김철수, 2010: 35)')
    expect(test.editor.state.doc).toBe(doc)
    test.undo()
    expect(citation().sourceJoiner).toBe('; ')
  })

  it.each([
    ['여러 문헌 사이', '', ' / ', '(김철수 2010 / 이영희 2015)'],
    ['국내 저자 셋 이상', ' ', '외 여럿', '(김철수 외 여럿 2010)'],
  ])('[%s]를 직접 입력하고, 비우면 이유를 알리고 적용하지 않는다', (name, empty, text, shown) => {
    pick(name, '직접 입력')
    enter(name, empty)
    const { input, message } = row(name)
    expect(message.textContent).toContain('비워 둘 수 없습니다')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    press(input, 'Enter')
    expect(onChooseSettings).not.toHaveBeenCalled()

    enter(name, text)
    expect(message.textContent).toBe(`이렇게 보입니다: ${shown}`)
    press(input, 'Enter')
    expect(onChooseSettings).toHaveBeenCalledTimes(1)
    close()
    openDialog()
    openTab('본문 인용')
    expect(row(name).input.value).toBe(text)
    expect(row(name).select.selectedOptions[0]?.text).toBe('직접 입력')
  })
})

describe('참고문헌 목록의 설정', () => {
  const templates = () => getBibliographySettings(test.editor.state).sourceTemplates
  const area = () => row('목록의 틀').area
  const message = () => row('목록의 틀').custom.querySelector('p')!
  const button = (label: string) =>
    [...row('목록의 틀').custom.querySelectorAll('button')].find(
      ({ textContent }) => textContent === label,
    )!

  beforeEach(() => openTab('참고문헌 목록'))

  it('종류를 고르면 그 종류의 틀과 쓸 수 있는 칸, 미리 보기를 보여 준다', () => {
    expect(options('문헌의 종류')).toHaveLength(10)
    pick('문헌의 종류', '국내 학술지 논문')
    expect(area().value).toBe(DEFAULT_TEMPLATES.article)
    const fields = [...row('목록의 틀').custom.querySelectorAll('.template-fields button')]
    expect(fields.map(({ textContent }) => textContent)).toEqual([
      '{저자}',
      '{연도}',
      '{제목}',
      '{학술지}',
      '{권과 호}',
      '{학회}',
      '{쪽}',
    ])
    expect(message().textContent).toBe(
      '이렇게 보입니다: 김철수·이영희(2010), 「제목」, 『국어학』 81, 국어학회, 145-189.',
    )
    expect(button('기본 모양으로').disabled).toBe(true)
  })

  it('틀을 바꾸면 그 종류만 바뀌고, [기본 모양으로]를 누르면 돌아온다', () => {
    pick('문헌의 종류', '국내 학술지 논문')
    enter('목록의 틀', '{저자}. {연도}. {제목}.')
    expect(message().textContent).toBe('이렇게 보입니다: 김철수·이영희. 2010. 제목.')
    press(area(), 'Enter', { isComposing: true })
    expect(templates()).toEqual({})
    expect(press(area(), 'Enter')).toBe(true)
    expect(templates()).toEqual({ article: '{저자}. {연도}. {제목}.' })
    expect(onChooseSettings).toHaveBeenCalledTimes(1)

    pick('문헌의 종류', '국내 책')
    expect(area().value).toBe(DEFAULT_TEMPLATES.book)
    pick('문헌의 종류', '국내 학술지 논문')
    expect(area().value).toBe('{저자}. {연도}. {제목}.')
    button('기본 모양으로').click()
    expect(area().value).toBe(DEFAULT_TEMPLATES.article)
    expect(templates()).toEqual({})
  })

  it.each([
    ['{연도}, {제목}.', '{저자} 칸이 없어서'],
    ['{저자}, {연도}.', '{제목} 칸이 없어서'],
    ['{저자}, {제목}, {학술지}.', '{학술지}: 국내 책에 없는 칸이라서'],
    ['{저자}, {제목', '중괄호의 짝이 맞지 않아서'],
    ['', '{저자} 칸이 없어서'],
  ])('틀이 %s이면 이유를 알리고 적용하지 않는다', (template, reason) => {
    enter('목록의 틀', template)
    expect(message().textContent).toContain(reason)
    expect(area().getAttribute('aria-invalid')).toBe('true')
    press(area(), 'Enter')
    area().blur()
    close()
    expect(templates()).toEqual({})
    expect(onChooseSettings).not.toHaveBeenCalled()
  })

  it('칸의 이름을 누르면 커서 자리에 들어가고, 칸을 벗어나면 적용한다', () => {
    enter('목록의 틀', '{저자}: .')
    area().setSelectionRange(6, 6)
    button('{제목}').click()
    expect(area().value).toBe('{저자}: {제목}.')
    expect(document.activeElement).toBe(area())
    expect(templates()).toEqual({})
    area().blur()
    expect(templates()).toEqual({ book: '{저자}: {제목}.' })
  })

  it('여러 줄을 붙여 넣으면 한 줄로 쓰고, Esc로 닫으면 쓰던 것을 버린다', () => {
    enter('목록의 틀', ' {저자}.\n{제목}.\n')
    press(area(), 'Enter')
    expect(templates()).toEqual({ book: '{저자}. {제목}.' })
    enter('목록의 틀', '{저자}, {제목}')
    test.dialog()!.dispatchEvent(new Event('cancel'))
    expect(templates()).toEqual({ book: '{저자}. {제목}.' })
  })
})
