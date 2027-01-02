import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFileBar } from './fileBar'
import { openHelpOnFirstVisit } from './helpDialog'
import { JOSA_LABELS } from '../numbering/josa'
import { MemoryFiles } from '../storage/memoryFiles'
import { readSeenUpdate } from '../storage/updateRecord'
import { TestEditor } from './testEditor'
import { createToolbar } from './toolbar'
import { UPDATE_NOTES, findAnnouncedNote } from './updateNotes'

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

const closeButton = () =>
  test.dialog()!.querySelector<HTMLButtonElement>('.settings-buttons button')!
const close = () => closeButton().click()

const TITLES = [
  '예문 쓰기',
  '참조 넣기',
  '참고문헌과 인용',
  '옮기기와 지우기',
  '글자 모양',
  '줄 번호',
  '저장',
  '한글로 옮기기',
  '설정',
]

const tabs = () => [...test.dialog()!.querySelectorAll<HTMLElement>('[role=tab]')]
const selectedTab = () => tabs().find((tab) => tab.getAttribute('aria-selected') === 'true')!
const choose = (title: string) => tabs().find((tab) => tab.textContent === title)!.click()
const shownTopics = () =>
  [...test.dialog()!.querySelectorAll<HTMLElement>('[role=tabpanel]')].filter((p) => !p.hidden)
/** 지금 보이는 주제의 내용 */
const topic = () => shownTopics()[0]!
const topicWithJosa = () => {
  choose('참조 넣기')
  return topic()
}
const press = (target: HTMLElement, key: string, repeat = false) =>
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true }),
  )

describe('도움말의 주제', () => {
  it('정한 주제를 순서대로 늘어놓고, "예문 쓰기"만 보여 주며 그 주제에 초점을 둔다', async () => {
    start('문단|')
    await openHelp()
    expect(tabs().map((tab) => tab.textContent)).toEqual(TITLES)
    expect(shownTopics()).toHaveLength(1)
    expect(topic().querySelector('h3')!.textContent).toBe('예문 쓰기')
    expect(document.activeElement).toBe(selectedTab())
    expect(test.dialog()!.textContent).not.toContain('`')
  })

  it('누른 주제 하나만 보여 준다', async () => {
    start('문단|')
    await openHelp()
    for (const title of TITLES) {
      choose(title)
      expect(shownTopics()).toHaveLength(1)
      expect(topic().querySelector('h3')!.textContent).toBe(title)
      expect(selectedTab().textContent).toBe(title)
    }
  })

  it('↑, ↓로 옮기고 끝에서는 반대쪽 끝으로 이어진다. ←, →는 쓰지 않는다', async () => {
    start('문단|')
    await openHelp()
    press(selectedTab(), 'ArrowUp')
    expect(selectedTab().textContent).toBe('설정')
    expect(document.activeElement).toBe(selectedTab())
    press(selectedTab(), 'ArrowDown')
    expect(selectedTab().textContent).toBe('예문 쓰기')
    press(selectedTab(), 'ArrowDown')
    expect(selectedTab().textContent).toBe('참조 넣기')
    expect(topic().querySelector('h3')!.textContent).toBe('참조 넣기')
    press(selectedTab(), 'ArrowRight')
    expect(selectedTab().textContent).toBe('참조 넣기')
  })

  it('세로로 놓인 탭으로 알리고, Tab으로는 고른 주제와 그 내용에만 간다', async () => {
    start('문단|')
    await openHelp()
    choose('저장')
    const list = test.dialog()!.querySelector('[role=tablist]')!
    expect(list.getAttribute('aria-orientation')).toBe('vertical')
    expect(list.getAttribute('aria-label')).toBe('도움말의 주제')
    expect(tabs().filter((tab) => tab.tabIndex === 0)).toEqual([selectedTab()])
    expect(selectedTab().getAttribute('aria-controls')).toBe(topic().id)
    expect(topic().getAttribute('aria-labelledby')).toBe(selectedTab().id)
    expect(topic().tabIndex).toBe(0)
  })

  it('주제를 바꾸면 맨 위부터 보여 준다', async () => {
    start('문단|')
    await openHelp()
    const content = test.dialog()!.querySelector('.help-content')!
    content.scrollTop = 50
    choose('설정')
    expect(content.scrollTop).toBe(0)
  })

  it('다른 주제를 보다가 닫았어도 다시 열면 "예문 쓰기"부터 보여 준다', async () => {
    start('문단|')
    await openHelp()
    choose('저장')
    close()
    await openHelp()
    expect(selectedTab().textContent).toBe('예문 쓰기')
  })
})

describe('도움말의 글', () => {
  it.each([
    ['참조 넣기', ['((', '3~5', 'Shift+클릭', 'Ctrl+K', '참조에서 빠집니다', '(2)라벨']],
    ['참고문헌과 인용', ['Ctrl+Shift+K', 'Ctrl+Enter', '(??)', '[추가]']],
    ['한글로 옮기기', ['참고문헌 목록이 담깁니다', '[목록에 넣기]']],
    ['설정', ['본문 인용', '{저자}({연도}), 『{제목}』', '[기본 모양으로]']],
  ])('"%s"에 꼭 알아야 할 것을 알린다', async (title, texts) => {
    start('문단|')
    await openHelp()
    choose(title)
    for (const text of texts) expect(topic().textContent).toContain(text)
  })

  it('누르는 키와 입력하는 글에만 상자를 쓴다', async () => {
    start('문단|')
    await openHelp()
    const boxes = [...test.dialog()!.querySelectorAll('kbd')].map((key) => key.textContent)
    expect(boxes).toContain('Ctrl+Enter')
    expect(boxes).toContain('1가~다')
    expect(boxes).not.toContain('(??)')
    expect(boxes).not.toContain('2010a')
  })

  it('문장마다 나누어 묶고, 글로 읽을 때는 문장 사이를 띄어 쓴다', async () => {
    start('문단|')
    await openHelp()
    choose('참조 넣기')
    const items = [...topic().querySelectorAll('li')]
    const item = items.find((li) => li.textContent.startsWith('지운 예문은'))!
    expect([...item.children].map((sentence) => sentence.textContent)).toEqual([
      '지운 예문은 참조에서 빠집니다.',
      '모두 지우면 (??)로 보입니다.',
    ])
    expect(item.textContent).toBe('지운 예문은 참조에서 빠집니다. 모두 지우면 (??)로 보입니다.')
  })
})

describe('도움말 창', () => {
  it('"참조 넣기"의 조사에 실제로 맞추는 조사를 모두 짝으로 보여 준다', async () => {
    start('문단|')
    await openHelp()
    choose('참조 넣기')
    expect(topic().querySelector('h4')!.textContent).toBe('조사')
    const items = [...topic().querySelectorAll('.help-items li')].map((li) => li.textContent)
    expect(items).toEqual(JOSA_LABELS)
    expect(items).toContain('(이)거나')
  })

  it('조사 목록은 닫힌 채로 시작하고, 개수를 보여 주는 줄을 누르면 펼치고 닫는다', async () => {
    start('문단|')
    await openHelp()
    const details = () => topicWithJosa().querySelector('details')!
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
    const summary = topicWithJosa().querySelector('summary')!
    expect(press(summary, 'Enter')).toBe(true)
    expect(press(summary, 'Enter', true)).toBe(false)
  })

  it('누르고 있는 키로 이어서 스크롤할 수 있고, 버튼은 이어서 눌리지 않는다', async () => {
    start('문단|')
    await openHelp()
    const isBlocked = (target: HTMLElement, key: string) => {
      press(target, key)
      return !press(target, key, true)
    }
    expect(isBlocked(topic(), 'ArrowDown')).toBe(false)
    expect(isBlocked(closeButton(), 'Enter')).toBe(true)
  })

  it('제목이나 빈 곳을 눌러 초점이 창으로 가도 키보드로 계속 쓸 수 있게 고른 주제로 돌아온다', async () => {
    start('문단|')
    await openHelp()
    choose('저장')
    const dialog = test.dialog()!
    dialog.tabIndex = -1 // jsdom은 속성이 없는 창에 초점을 두지 못한다.
    dialog.focus()
    expect(document.activeElement).toBe(selectedTab())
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

  it('업데이트 내역이나 그 창으로 가는 버튼과 링크가 없다', async () => {
    start('문단|')
    await openHelp()
    const text = test.dialog()!.textContent
    expect(text).not.toContain('업데이트')
    for (const { version } of UPDATE_NOTES) expect(text).not.toContain(version)
    expect(test.dialog()!.querySelectorAll('a')).toHaveLength(0)
    const buttons = [...test.dialog()!.querySelectorAll('button:not([role=tab])')].map(
      (button) => button.textContent,
    )
    expect(buttons).toEqual(['닫기'])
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
    expect(readSeenUpdate()).toBe(findAnnouncedNote(UPDATE_NOTES)!.version)
  })
})
