import { afterEach, describe, expect, it, vi } from 'vitest'
import { readSeenUpdate, writeSeenUpdate } from '../storage/updateRecord'
import { TestEditor } from './testEditor'
import { openUpdatesOnNewVersion } from './updateDialog'
import type { UpdateNote } from './updateNotes'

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
  it('여러 버전을 건너뛰었으면 아직 알리지 않은 것을 최신 것부터 한 창에 모아 보여 준다', () => {
    test = new TestEditor('문단|')
    writeSeenUpdate('1.1.0')
    openUpdatesOnNewVersion(test.editor, NOTES)
    expect(test.dialog()!.querySelector('h2')!.textContent).toBe('이번에 바뀐 것')
    expect(versions()).toEqual(['1.3.0 버전', '1.2.0 버전'])
    expect(test.dialog()!.textContent).toContain('둘째의 둘째입니다.')
    expect(test.dialog()!.textContent).not.toContain('첫째입니다.')
    expect(readSeenUpdate()).toBe('1.3.0')
  })

  it('알린 기록이 없으면 모두 보여 준다', () => {
    test = new TestEditor('문단|')
    openUpdatesOnNewVersion(test.editor, NOTES)
    expect(versions()).toEqual(['1.3.0 버전', '1.2.0 버전', '1.1.0 버전'])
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
