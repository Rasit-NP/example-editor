import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_NUMBERING_SETTINGS } from '../numbering/numbering'
import { getNumberingSettings } from './exampleNumbering'
import { createReference } from './reference'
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
  test.dialog()!.querySelector('button')!.click()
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
  const { input } = row(name)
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
    expect(toolbar.lastElementChild?.textContent).toBe('오류 참조 1개')
  })

  it('보기에서 형식을 고르면 바로 바뀌고 고른 설정을 알린다', () => {
    pick('하위 예문 참조', '(1)가')
    expect(test.lines()[0]).toBe('본|문 [(1)] [(1)나] [(??)]')
    expect(onChooseSettings.mock.calls).toEqual([
      [{ ...DEFAULT_NUMBERING_SETTINGS, subExampleReferenceFormat: '({n}){s}' }],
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
    view.dispatch(state.tr.insert(1, createReference(state.schema, [first!, second!], [])))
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
      [{ ...DEFAULT_NUMBERING_SETTINGS, pairStyle: 'range' }],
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
