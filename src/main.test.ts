import type { Editor } from '@tiptap/core'
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DEFAULT_NUMBERING_SETTINGS } from './numbering/numbering'
import { serializeDocument } from './storage/documentFormat'
import { MemoryRecovery } from './storage/memoryRecovery'
import type { RecoveryStore } from './storage/recoveryStore'

let memory: MemoryRecovery
let store: RecoveryStore
let pageCount = 0

vi.mock('./storage/browserRecovery', () => ({
  get browserRecovery() {
    return store
  },
}))

beforeEach(() => {
  memory = new MemoryRecovery()
})

afterEach(() => {
  vi.restoreAllMocks()
  // 페이지마다 만든 편집기를 정리한다. Tiptap은 편집 영역 요소에 편집기를 붙여 둔다.
  for (const element of document.querySelectorAll<HTMLElement & { editor?: Editor }>('.tiptap')) {
    element.editor?.destroy()
  }
  document.body.replaceChildren()
  localStorage.clear()
})

// 편집기는 초점을 얻고 20ms 뒤에 선택을 맞춘다. 정리한 뒤에도 남은 그 타이머가
// 테스트 환경이 사라진 다음에 실행되지 않게 기다린다.
afterAll(() => new Promise((resolve) => setTimeout(resolve, 50)))

/** 페이지를 새로 연다. */
async function openPage() {
  document.body.innerHTML =
    '<header id="top-bar"><div id="file-bar"></div><div id="toolbar"></div></header><main id="editor"></main>'
  store = memory.openTab().store
  // 주소가 달라야 같은 모듈을 다시 실행한다.
  const page = `./main.ts?page=${pageCount++}`
  await import(/* @vite-ignore */ page)
  await vi.waitFor(() => {
    if (document.querySelector('[inert]') && !dialog()) throw new Error('복구본을 찾는 중입니다.')
  })
  // 복구가 끝난 다음에 이어서 하는 일까지 기다린다.
  await new Promise((resolve) => setTimeout(resolve))
}

function keep(text: string) {
  const content = [{ type: 'paragraph', content: [{ type: 'text', text }] }]
  memory.copies.set(text, {
    text: serializeDocument({ type: 'doc', content }, DEFAULT_NUMBERING_SETTINGS),
    file: null,
    keptAt: new Date(2020, 0, 2),
  })
}

const dialog = () => document.querySelector<HTMLDialogElement>('dialog[open]')
const dialogCount = () => document.querySelectorAll('dialog').length
const isHelp = () => dialog()?.classList.contains('help-dialog') ?? false

function answer(label: string) {
  ;[...dialog()!.querySelectorAll('button')]
    .find(({ textContent }) => textContent === label)!
    .click()
}

it('처음 열면 도움말이 나오고, 다시 열면 나오지 않는다', async () => {
  await openPage()
  expect(isHelp()).toBe(true)
  // 닫지 않고 새로 고쳐도 이미 보여 준 것이다.
  await openPage()
  expect(dialog()).toBeNull()
})

it('복구를 묻고 더 남았다고 알린 다음에 나온다', async () => {
  keep('하나')
  keep('둘')
  await openPage()
  expect(isHelp()).toBe(false)
  answer('복구하기')
  await vi.waitFor(() => expect(dialog()?.textContent).toContain('더 남아 있습니다'))
  expect(dialogCount()).toBe(1)
  answer('확인')
  await vi.waitFor(() => expect(isHelp()).toBe(true))
  expect(dialogCount()).toBe(1)
  answer('닫기')
  expect(document.activeElement).toBe(document.querySelector('.tiptap'))
})

it('복구본의 저장소를 쓸 수 없어도 도움말이 나오고, 닫으면 편집할 수 있다', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  memory.error = new Error('저장소를 쓸 수 없습니다.')
  await openPage()
  expect(isHelp()).toBe(true)
  answer('닫기')
  expect(document.querySelector('[inert]')).toBeNull()
})

it('기록을 남길 수 없으면 도움말 없이 바로 편집할 수 있다', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('막힘', 'SecurityError')
  })
  await openPage()
  expect(dialog()).toBeNull()
  expect(document.querySelector('[inert]')).toBeNull()
})
