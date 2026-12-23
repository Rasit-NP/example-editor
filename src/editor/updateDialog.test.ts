import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryFiles } from '../storage/memoryFiles'
import { readSeenUpdate, writeSeenUpdate } from '../storage/updateRecord'
import { createFileBar } from './fileBar'
import { TestEditor } from './testEditor'
import { createToolbar } from './toolbar'
import { openUpdateHistory, openUpdatesOnNewVersion } from './updateDialog'
import { UPDATE_NOTES, type UpdateNote } from './updateNotes'

let test: TestEditor

afterEach(() => {
  test.dialog()?.dispatchEvent(new Event('cancel'))
  test.destroy()
  vi.restoreAllMocks()
  localStorage.clear()
})

const NOTES: UpdateNote[] = [
  { version: '1.3.0', items: ['셋째입니다.'] },
  { version: '1.2.0', items: ['둘째입니다.', '둘째의 둘째입니다.'] },
  { version: '1.1.0', items: ['첫째입니다.'] },
]

const versions = () => [...test.dialog()!.querySelectorAll('h3')].map((h) => h.textContent)

describe('업데이트 알림', () => {
  it.each([
    ['여러 버전을 건너뛰었어도', '1.1.0'],
    ['알린 기록이 없어도', null],
  ])('%s 최신 버전만 보여 주고, 지난 내용을 볼 곳을 알린다', (_name, seen) => {
    test = new TestEditor('문단|')
    if (seen) writeSeenUpdate(seen)
    openUpdatesOnNewVersion(test.editor, NOTES)
    expect(test.dialog()!.querySelector('h2')!.textContent).toBe('이번에 바뀐 것')
    expect(versions()).toEqual(['1.3.0 버전'])
    const text = test.dialog()!.textContent
    expect(text).toContain('셋째입니다.')
    expect(text).not.toContain('둘째입니다.')
    expect(text).not.toContain('첫째입니다.')
    expect(text).toContain('지난 내용은 위쪽의 [업데이트 내역]에서')
    expect(text).not.toContain('도움말')
    expect(readSeenUpdate()).toBe('1.3.0')
  })

  it.each(['1.3.0', '1.10.0'])('%s까지 알렸으면 보여 주지 않는다', (seen) => {
    test = new TestEditor('문단|')
    writeSeenUpdate(seen)
    openUpdatesOnNewVersion(test.editor, NOTES)
    expect(test.dialog()).toBeNull()
    expect(readSeenUpdate()).toBe(seen)
  })

  it('한 번 보여 줬으면 Esc로 닫았어도 다시 나오지 않는다', () => {
    test = new TestEditor('문단 [(1)]', '(1) 예|문|', '가. 하나')
    const { doc, selection } = test.editor.state
    openUpdatesOnNewVersion(test.editor, NOTES)
    test.dialog()!.dispatchEvent(new Event('cancel'))
    expect(test.dialog()).toBeNull()
    expect(test.editor.state.doc).toBe(doc)
    expect(test.editor.state.selection.eq(selection)).toBe(true)
    expect(document.activeElement).toBe(test.dom)
    openUpdatesOnNewVersion(test.editor, NOTES)
    expect(test.dialog()).toBeNull()
  })

  it('기록을 남길 수 없으면 보여 주지 않는다', () => {
    test = new TestEditor('문단|')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('막힘', 'SecurityError')
    })
    openUpdatesOnNewVersion(test.editor, NOTES)
    expect(test.dialog()).toBeNull()
  })
})

describe('업데이트 내역 창', () => {
  let toolbar: HTMLElement

  function start(...lines: string[]) {
    test = new TestEditor(...lines)
    toolbar = document.createElement('div')
    createToolbar(toolbar, test.editor)
  }

  function clickHistory() {
    ;[...toolbar.querySelectorAll('button')]
      .find(({ textContent }) => textContent === '업데이트 내역')!
      .click()
  }

  async function openHistory() {
    clickHistory()
    await vi.waitFor(() => expect(test.dialog()).not.toBeNull())
  }

  const close = () => test.dialog()!.querySelector('button')!.click()
  const details = () => [...test.dialog()!.querySelectorAll('details')]
  const opened = () => details().map(({ open }) => open)

  it('모든 버전을 최신 것부터 보여 주고 최신 버전만 펼쳐 둔다', () => {
    test = new TestEditor('문단|')
    openUpdateHistory(test.editor, NOTES)
    expect(test.dialog()!.querySelector('h2')!.textContent).toBe('업데이트 내역')
    const shown = details().map((element) => [
      element.querySelector('summary')!.textContent,
      ...[...element.querySelectorAll('li')].map((li) => li.textContent),
    ])
    expect(shown).toEqual([
      ['1.3.0 버전', '셋째입니다.'],
      ['1.2.0 버전', '둘째입니다.', '둘째의 둘째입니다.'],
      ['1.1.0 버전', '첫째입니다.'],
    ])
    expect(opened()).toEqual([true, false, false])
  })

  it('[업데이트 내역]을 누르면 알림 파일의 모든 버전이 나온다', async () => {
    start('문단|')
    await openHistory()
    expect(details().map((element) => element.querySelector('summary')!.textContent)).toEqual(
      UPDATE_NOTES.map(({ version }) => `${version} 버전`),
    )
    expect(document.activeElement).toBe(test.dialog()!.querySelector('.reading-content'))
  })

  it('버전마다 펼치고 닫으며, 다시 열면 최신 버전만 펼쳐진 처음 상태다', async () => {
    start('문단|')
    await openHistory()
    const first = opened()
    const summaries = [...test.dialog()!.querySelectorAll('summary')]
    summaries[0]!.click()
    summaries[1]!.click()
    expect(opened().slice(0, 2)).toEqual([false, true])
    summaries[1]!.click()
    expect(opened().slice(0, 2)).toEqual([false, false])
    close()
    await openHistory()
    expect(opened()).toEqual(first)
    expect(first).toEqual(UPDATE_NOTES.map((_note, index) => index === 0))
  })

  it.each([
    ['[닫기]', close],
    ['Esc', () => test.dialog()!.dispatchEvent(new Event('cancel'))],
  ])('%s로 닫으면 문서와 선택한 글이 그대로이고 편집기로 돌아간다', async (_name, closeBy) => {
    start('문단 [(1)]', '(1) 예|문|', '가. 하나')
    const { doc, selection } = test.editor.state
    await openHistory()
    closeBy()
    expect(test.dialog()).toBeNull()
    expect(test.editor.state.doc).toBe(doc)
    expect(test.editor.state.selection.eq(selection)).toBe(true)
    expect(document.activeElement).toBe(test.dom)
  })

  it('실행 취소 기록과 저장하지 않은 변경의 표시를 바꾸지 않는다', async () => {
    start()
    const listeners = new AbortController()
    const bar = document.createElement('div')
    const file = createFileBar(bar, test.editor, new MemoryFiles(), { signal: listeners.signal })
    await openHistory()
    close()
    expect(file.getState().isDirty).toBe(false)
    test.type('하나')
    await openHistory()
    close()
    expect(file.getState().isDirty).toBe(true)
    test.undo()
    expect(test.lines()).toEqual(['|'])
    await openHistory()
    close()
    test.redo()
    expect(test.lines()[0]).toContain('하나')
    listeners.abort()
  })

  it('조합하던 글자가 문서에 들어간 다음에 열린다', async () => {
    start('|')
    const composition = test.compose('한')
    clickHistory()
    expect(test.dialog()).toBeNull()
    composition.end()
    await vi.waitFor(() => expect(test.dialog()).not.toBeNull())
    close()
    expect(test.lines()).toEqual(['한|'])
  })
})
