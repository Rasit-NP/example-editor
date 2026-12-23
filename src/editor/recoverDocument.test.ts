import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { serializeDocument } from '../storage/documentFormat'
import { DEFAULT_DOCUMENT_SETTINGS } from '../storage/documentSettings'
import { MemoryFiles } from '../storage/memoryFiles'
import { MemoryRecovery } from '../storage/memoryRecovery'
import { createFileBar } from './fileBar'
import { recoverDocument } from './recoverDocument'
import { TestEditor } from './testEditor'

let test: TestEditor
let files: MemoryFiles
let memory: MemoryRecovery
let bar: HTMLElement
let listeners: AbortController

beforeEach(() => {
  test = new TestEditor()
  files = new MemoryFiles()
  memory = new MemoryRecovery()
  bar = document.createElement('div')
  document.body.append(bar)
  listeners = new AbortController()
})

afterEach(() => {
  listeners.abort()
  test.destroy()
  bar.remove()
})

function keep(text: string, fileName: string | null) {
  const content = [{ type: 'paragraph', content: [{ type: 'text', text }] }]
  const savedAt = new Date(2020, 0, 2)
  memory.copies.set(text, {
    text: serializeDocument(
      { type: 'doc', attrs: { bibliography: [] }, content },
      DEFAULT_DOCUMENT_SETTINGS,
    ),
    file: fileName && { ref: { name: fileName }, text: '', savedAt },
    keptAt: new Date(2020, 0, 2, 15, 4),
  })
}

const start = () =>
  recoverDocument(
    test.editor,
    createFileBar(bar, test.editor, files, { signal: listeners.signal }),
    memory.openTab().store,
    [bar, test.element],
  )
const isBlocked = () => bar.hasAttribute('inert') && test.element.hasAttribute('inert')
const pressSave = () =>
  document.body.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, code: 'KeyS', key: 's', ctrlKey: true }),
  )

it('파일 이름과 시각을 보여 주고, 고를 때까지 입력을 막는다', async () => {
  keep('하나', '논문.yemun')
  const done = start()
  expect(isBlocked()).toBe(true)
  pressSave()
  await vi.waitFor(() => expect(test.question()).toContain('파일: 논문.yemun'))
  expect(test.question()).toContain('2020년 1월 2일 오후 3:04')
  expect(document.activeElement?.textContent).toBe('복구하기')
  expect(isBlocked()).toBe(true)

  test.answer('복구하기')
  await done
  expect(isBlocked()).toBe(false)
  expect(test.lines()).toEqual(['|하나'])
  expect(bar.querySelector('.file-name')!.textContent).toBe('논문.yemun')
  expect(bar.querySelector('[role="status"]')!.textContent).toContain('저장하지 않은 변경')
  expect(document.activeElement).toBe(test.dom)
  expect(files.calls).toEqual([])
})

it('Esc로 닫으면 버리지 않고 다시 묻는다', async () => {
  keep('하나', null)
  const done = start()
  await vi.waitFor(() => expect(test.question()).toContain('새 문서'))
  for (let count = 0; count < 3; count++) {
    const dialog = test.dialog()!
    dialog.dispatchEvent(new Event('cancel'))
    expect(test.dialog()).not.toBeNull()
    expect(test.dialog()).not.toBe(dialog)
  }
  expect(memory.copies.size).toBe(1)
  test.answer('버리기')
  await done
  expect(memory.copies.size).toBe(0)
  expect(test.lines()).toEqual(['|'])
})

it('남아 있는 것이 없으면 묻지 않고 바로 시작한다', async () => {
  await start()
  expect(test.dialog()).toBeNull()
  expect(isBlocked()).toBe(false)
})

it('저장소를 쓸 수 없어도 입력을 막아 두지 않는다', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  memory.error = new Error('저장소를 쓸 수 없습니다.')
  await start()
  expect(isBlocked()).toBe(false)
})
