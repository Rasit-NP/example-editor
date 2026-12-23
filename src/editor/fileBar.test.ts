import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryFiles } from '../storage/memoryFiles'
import { createFileBar, formatTime } from './fileBar'
import { TestEditor } from './testEditor'

let test: TestEditor
let files: MemoryFiles
let bar: HTMLElement
let listeners: AbortController

beforeEach(() => {
  test = new TestEditor('하나|')
  files = new MemoryFiles()
  bar = document.createElement('div')
  document.body.append(bar)
  listeners = new AbortController()
  createFileBar(bar, test.editor, files, { signal: listeners.signal })
})

afterEach(() => {
  listeners.abort()
  test.destroy()
  bar.remove()
})

const name = () => bar.querySelector('.file-name')!.textContent
const status = () => bar.querySelector('[role="status"]')!.textContent

function click(label: string) {
  const found = [...document.querySelectorAll('button')].find(
    ({ textContent }) => textContent === label,
  )
  if (!found) throw new Error(`[${label}] 버튼이 없습니다.`)
  found.click()
}

/** 키를 누르고, 브라우저의 기본 동작을 막았는지 돌려준다. */
function press(target: EventTarget, init: KeyboardEventInit): boolean {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  return !target.dispatchEvent(event)
}

/** 창을 닫으려 할 때 브라우저가 경고하는지 본다. */
function warnsBeforeClosing(): boolean {
  return !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
}

async function saveAs(fileName: string) {
  files.choice = fileName
  click('다른 이름으로 저장')
  await vi.waitFor(() => expect(name()).toBe(fileName))
}

describe('파일 이름과 저장 상태', () => {
  it('새 문서, 바뀐 문서, 저장한 문서를 구별해 보여 준다', async () => {
    expect([name(), status()]).toEqual(['새 문서', '아직 저장하지 않았습니다'])
    test.type('둘')
    expect(status()).toBe('저장하지 않은 변경이 있습니다')
    await saveAs('논문.yemun')
    expect(status()).toMatch(/^모두 저장했습니다 · 마지막 저장 오[전후] \d+:\d\d$/)
    test.type('셋')
    expect(status()).toMatch(/^저장하지 않은 변경이 있습니다 · 마지막 저장 /)
  })

  it('저장하는 동안에는 저장하는 중이라고 알린다', async () => {
    let shown: string | null = null
    files.beforeWrite = () => {
      shown = status()
    }
    await saveAs('논문.yemun')
    expect(shown).toBe('저장하는 중…')
  })

  it('저장한 때가 오늘이 아니면 날짜도 적는다', () => {
    const now = new Date(2026, 11, 13, 20, 0)
    expect(formatTime(new Date(2026, 11, 13, 9, 5), now)).toBe('오전 9:05')
    expect(formatTime(new Date(2026, 11, 12, 14, 5), now)).toBe('12월 12일 오후 2:05')
    expect(formatTime(new Date(2025, 11, 13, 14, 5), now)).toBe('2025년 12월 13일 오후 2:05')
  })
})

describe('단축키', () => {
  it.each([
    ['Ctrl+O', { key: 'o', code: 'KeyO' }, 'chooseToOpen'],
    ['한글 입력 상태의 Ctrl+O', { key: 'ㅐ', code: 'KeyO' }, 'chooseToOpen'],
    ['Ctrl+S', { key: 's', code: 'KeyS' }, 'chooseToSave 새 문서.yemun'],
    ['Ctrl+Shift+S', { key: 'S', code: 'KeyS', shiftKey: true }, 'chooseToSave 새 문서.yemun'],
  ])('%s는 편집기에 초점이 없어도 동작하고 브라우저의 기본 동작을 막는다', async (_name, init, call) => {
    test.dom.blur()
    expect(press(document.body, { ...init, ctrlKey: true })).toBe(true)
    await vi.waitFor(() => expect(files.calls).toEqual([call]))
  })

  it('Ctrl+Shift+S는 파일이 있어도 새로 고른다', async () => {
    await saveAs('논문.yemun')
    files.choice = null
    files.calls.length = 0
    press(test.dom, { key: 'S', code: 'KeyS', ctrlKey: true, shiftKey: true })
    await vi.waitFor(() => expect(files.calls).toEqual(['chooseToSave 논문.yemun']))
  })

  it('다른 키는 막지 않는다', () => {
    expect(press(document.body, { key: 's', code: 'KeyS' })).toBe(false)
    expect(press(document.body, { key: 's', code: 'KeyS', ctrlKey: true, altKey: true })).toBe(false)
    expect(press(document.body, { key: 'O', code: 'KeyO', ctrlKey: true, shiftKey: true })).toBe(false)
    expect(files.calls).toEqual([])
  })

  it('누르고 있거나 창이 떠 있으면 기본 동작만 막는다', async () => {
    const save = { key: 's', code: 'KeyS', ctrlKey: true }
    expect(press(test.dom, { ...save, repeat: true })).toBe(true)
    const dialog = document.createElement('dialog')
    document.body.append(dialog)
    dialog.showModal()
    expect(press(dialog, save)).toBe(true)
    dialog.remove()
    await Promise.resolve()
    expect(files.calls).toEqual([])
  })

  it('한글을 조합하는 중이면 조합을 끝낸 다음에 저장한다', async () => {
    const composition = test.compose('한')
    files.choice = '논문.yemun'
    expect(press(test.dom, { key: 'Process', code: 'KeyS', keyCode: 229, ctrlKey: true })).toBe(true)
    await Promise.resolve()
    expect(files.calls).toEqual([])
    composition.end()
    await vi.waitFor(() => expect(name()).toBe('논문.yemun'))
    expect(files.contents.get('논문.yemun')).toContain('"text":"한"')
    expect(document.activeElement).toBe(test.dom)
  })

  it('조합이 끝났다는 알림이 오지 않아도 저장한다', async () => {
    test.compose('한')
    files.choice = '논문.yemun'
    press(test.dom, { key: 'Process', code: 'KeyS', keyCode: 229, ctrlKey: true })
    await vi.waitFor(() => expect(name()).toBe('논문.yemun'))
  })
})

describe('묻고 알리는 창', () => {
  it('저장하지 않은 변경이 있을 때 열면 묻고, 답한 다음에 파일을 고른다', async () => {
    await saveAs('논문.yemun')
    test.type('둘')
    files.calls.length = 0
    click('열기')
    await vi.waitFor(() => expect(test.question()).toContain('그 변경은 사라집니다'))
    expect(document.activeElement?.textContent).toBe('취소')
    click('취소')
    expect(files.calls).toEqual([])
    expect(document.activeElement).toBe(test.dom)

    await vi.waitFor(() => {
      click('열기')
      expect(test.question()).not.toBeNull()
    })
    click('저장하지 않고 열기')
    await vi.waitFor(() => expect(test.lines()).toEqual(['|하나']))
  })

  it('다른 곳에서 바뀐 파일에 저장하면 [덮어쓰기]와 [취소]로 묻는다', async () => {
    await saveAs('논문.yemun')
    files.contents.set('논문.yemun', '다른 내용')
    click('저장')
    await vi.waitFor(() => expect(test.question()).toContain("'논문.yemun' 파일이 다른 곳에서"))
    click('덮어쓰기')
    await vi.waitFor(() => expect(files.contents.get('논문.yemun')).toContain('하나'))
  })

  it('실패하면 이유를 알리고 [확인]으로 닫는다', async () => {
    files.writeError = 'full'
    files.choice = '논문.yemun'
    click('저장')
    await vi.waitFor(() => expect(test.question()).toContain('공간이 부족합니다'))
    click('확인')
    expect(test.dialog()).toBeNull()
    expect([name(), test.lines()]).toEqual(['새 문서', ['하나|']])
  })
})

describe('창 닫기', () => {
  it('저장하지 않은 변경이 있거나 저장하는 중일 때만 경고한다', async () => {
    expect(warnsBeforeClosing()).toBe(false)
    test.type('둘')
    expect(warnsBeforeClosing()).toBe(true)
    await saveAs('논문.yemun')
    expect(warnsBeforeClosing()).toBe(false)

    let whileSaving = false
    files.beforeWrite = () => {
      whileSaving = warnsBeforeClosing()
    }
    await saveAs('다른 이름.yemun')
    expect(whileSaving).toBe(true)
  })
})
