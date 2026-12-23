import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFileBar } from './fileBar'
import { openHelpOnFirstVisit } from './helpDialog'
import { JOSA_LABELS } from '../numbering/josa'
import { MemoryFiles } from '../storage/memoryFiles'
import { readSeenUpdate } from '../storage/updateRecord'
import { TestEditor } from './testEditor'
import { createToolbar } from './toolbar'
import { UPDATE_NOTES } from './updateNotes'

let test: TestEditor
let toolbar: HTMLElement

beforeEach(() => {
  toolbar = document.createElement('div')
  document.body.append(toolbar)
})

afterEach(() => {
  if (test.dialog()) close()
  test.destroy()
  toolbar.remove()
  localStorage.clear()
})

function start(...lines: string[]) {
  test = new TestEditor(...lines)
  createToolbar(toolbar, test.editor)
}

function clickHelp() {
  ;[...toolbar.querySelectorAll('button')]
    .find(({ textContent }) => textContent === '도움말')!
    .click()
}

async function openHelp() {
  clickHelp()
  await vi.waitFor(() => expect(test.dialog()).not.toBeNull())
}

function close() {
  test.dialog()!.querySelector('button')!.click()
}

const content = () => test.dialog()!.querySelector<HTMLElement>('.reading-content')!

describe('도움말 창', () => {
  it('버튼을 누르면 정한 묶음을 순서대로 보여 준다', async () => {
    start('문단|')
    await openHelp()
    const headings = [...test.dialog()!.querySelectorAll('h3')].map((h) => h.textContent)
    expect(headings).toEqual([
      '예문 쓰기',
      '참조 넣기',
      '저절로 고쳐지는 조사',
      '참고문헌과 인용',
      '옮기기와 지우기',
      '글자 모양',
      '줄 번호',
      '저장',
      '한글로 옮기기',
      '설정',
      '최근에 바뀐 것',
    ])
    expect(content().textContent).not.toContain('`')
    expect(document.activeElement).toBe(content())
  })

  it('"참조 넣기"에 여러 개 넣기, 여러 개 고르기, 고치기, 지운 예문이 빠지는 것을 알린다', async () => {
    start('문단|')
    await openHelp()
    const section = [...content().querySelectorAll('section')].find(
      (s) => s.querySelector('h3')!.textContent === '참조 넣기',
    )!
    const text = section.textContent
    expect(text).toContain('3~5')
    expect(text).toContain('Shift+클릭')
    expect(text).toContain('Ctrl+K')
    expect(text).toContain('조용히 빠집니다')
  })

  it.each([
    ['참고문헌과 인용', ['Ctrl+Shift+K', 'Ctrl+Enter', '(??)', '[추가]']],
    ['한글로 옮기기', ['참고문헌 목록이 함께', '[목록에 넣기]']],
    ['설정', ['본문 인용', '[기본 모양으로]']],
  ])('"%s"에 꼭 알아야 할 것을 알린다', async (title, texts) => {
    start('문단|')
    await openHelp()
    const section = [...content().querySelectorAll('section')].find(
      (s) => s.querySelector('h3')!.textContent === title,
    )!
    for (const text of texts) expect(section.textContent).toContain(text)
  })

  it('"저절로 고쳐지는 조사"에 실제로 맞추는 조사를 모두 짝으로 보여 준다', async () => {
    start('문단|')
    await openHelp()
    const section = [...content().querySelectorAll('section')].find(
      (s) => s.querySelector('h3')!.textContent === '저절로 고쳐지는 조사',
    )!
    const items = [...section.querySelectorAll('.help-items li')].map((li) => li.textContent)
    expect(items).toEqual(JOSA_LABELS)
    expect(items).toContain('(이)거나')
  })

  it('조사 목록은 닫힌 채로 시작하고, 개수를 보여 주는 줄을 누르면 펼치고 닫는다', async () => {
    start('문단|')
    await openHelp()
    const details = () => content().querySelector('details')!
    const summary = () => details().querySelector('summary')!
    expect(summary().textContent).toBe(`조사 목록 보기 (${JOSA_LABELS.length}개)`)
    expect(details().open).toBe(false)
    summary().click()
    expect(details().open).toBe(true)
    summary().click()
    expect(details().open).toBe(false)

    summary().click()
    close()
    await openHelp()
    expect(details().open).toBe(false)
  })

  it('조사 목록을 펼치는 줄에서 Enter를 누르고 있어도 이어서 열고 닫지 않는다', async () => {
    start('문단|')
    await openHelp()
    const summary = content().querySelector('summary')!
    const press = (repeat: boolean) =>
      summary.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true }),
      )
    expect(press(false)).toBe(true)
    expect(press(true)).toBe(false)
  })

  it('누르고 있는 키로 이어서 스크롤할 수 있고, 버튼은 이어서 눌리지 않는다', async () => {
    start('문단|')
    await openHelp()
    const press = (target: HTMLElement, key: string, repeat: boolean) =>
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true }),
      )
    const isBlocked = (target: HTMLElement, key: string) => {
      press(target, key, false)
      return !press(target, key, true)
    }
    expect(isBlocked(content(), 'ArrowDown')).toBe(false)
    expect(isBlocked(test.dialog()!.querySelector('button')!, 'Enter')).toBe(true)
  })

  it('제목이나 빈 곳을 눌러 초점이 창으로 가도 키보드로 스크롤할 수 있게 글로 돌아온다', async () => {
    start('문단|')
    await openHelp()
    const dialog = test.dialog()!
    dialog.tabIndex = -1 // jsdom은 속성이 없는 창에 초점을 두지 못한다.
    dialog.focus()
    expect(document.activeElement).toBe(content())
  })

  it.each([
    ['[닫기]', close],
    ['Esc', () => test.dialog()!.dispatchEvent(new Event('cancel'))],
  ])('%s로 닫으면 문서와 선택한 글이 그대로이고 편집기로 돌아간다', async (_name, closeBy) => {
    start('문단 [(1)]', '(1) 예|문|', '가. 하나')
    const { doc, selection } = test.editor.state
    await openHelp()
    closeBy()
    expect(test.dialog()).toBeNull()
    expect(test.editor.state.doc).toBe(doc)
    expect(test.editor.state.selection.eq(selection)).toBe(true)
    expect(document.activeElement).toBe(test.dom)
  })

  it.each(['(1)', '가.'])('통째로 선택한 %s이 그대로 선택되어 있다', async (marker) => {
    start('문단|', '(1) 예문', '가. 하나')
    test.click(marker)
    await openHelp()
    close()
    expect(test.selected()).toBe(marker)
  })

  it('실행 취소 기록과 다시 실행 기록을 바꾸지 않는다', async () => {
    start('문단|')
    test.type('하나')
    await openHelp()
    close()
    test.undo()
    expect(test.lines()).toEqual(['문단|'])
    await openHelp()
    close()
    test.redo()
    expect(test.lines()[0]).toContain('문단하나')
  })

  it('저장하지 않은 변경의 표시를 바꾸지 않는다', async () => {
    start()
    const listeners = new AbortController()
    const bar = document.createElement('div')
    const file = createFileBar(bar, test.editor, new MemoryFiles(), { signal: listeners.signal })
    await openHelp()
    close()
    expect(file.getState().isDirty).toBe(false)
    test.type('하나')
    await openHelp()
    close()
    expect(file.getState().isDirty).toBe(true)
    listeners.abort()
  })

  it('조합하던 글자가 문서에 들어간 다음에 열린다', async () => {
    start('|')
    const composition = test.compose('한')
    clickHelp()
    expect(test.dialog()).toBeNull()
    composition.end()
    await vi.waitFor(() => expect(test.dialog()).not.toBeNull())
    expect(test.lines()).toEqual(['한|'])
    close()
    expect(test.lines()).toEqual(['한|'])
  })

  it('맨 아래의 "최근에 바뀐 것"에서 업데이트 알림을 최신 버전부터 다시 볼 수 있다', async () => {
    start('문단|')
    await openHelp()
    // 버전마다 안쪽에 section이 있으므로 제목으로 찾는다.
    const recent = [...content().querySelectorAll('section')].find(
      (s) => s.querySelector('h3')?.textContent === '최근에 바뀐 것',
    )!
    const versions = [...recent.querySelectorAll('h4')].map((h) => h.textContent)
    expect(versions).toEqual(UPDATE_NOTES.map(({ version }) => `${version} 버전`))
    expect(versions).toContain('1.1.0 버전')
    expect(recent.textContent).toContain(UPDATE_NOTES[0]!.items[0])
  })
})

describe('처음 열 때의 도움말', () => {
  it('한 번 나왔으면 Esc로 닫았어도 다시 나오지 않는다', () => {
    start('문단|')
    openHelpOnFirstVisit(test.editor)
    test.dialog()!.dispatchEvent(new Event('cancel'))
    expect(document.activeElement).toBe(test.dom)
    expect(openHelpOnFirstVisit(test.editor)).toBe(false)
    expect(test.dialog()).toBeNull()
  })

  it('지금까지의 업데이트 알림을 본 것으로 남긴다', () => {
    start('문단|')
    expect(openHelpOnFirstVisit(test.editor)).toBe(true)
    expect(readSeenUpdate()).toBe(UPDATE_NOTES[0]!.version)
  })
})
