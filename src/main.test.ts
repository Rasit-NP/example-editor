import type { Editor } from '@tiptap/core'
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import { UPDATE_NOTES, findAnnouncedNote } from './editor/updateNotes'
import { serializeDocument } from './storage/documentFormat'
import { DEFAULT_DOCUMENT_SETTINGS } from './storage/documentSettings'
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
    '<header id="top-bar"><div id="file-bar"></div><div id="toolbar"></div></header><main id="editor"></main><aside id="bibliography-panel" hidden></aside>'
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
    text: serializeDocument(
      { type: 'doc', attrs: { bibliography: [] }, content },
      DEFAULT_DOCUMENT_SETTINGS,
    ),
    file: null,
    keptAt: new Date(2020, 0, 2),
  })
}

const dialog = () => document.querySelector<HTMLDialogElement>('dialog[open]')
const dialogCount = () => document.querySelectorAll('dialog').length
const isHelp = () => dialog()?.classList.contains('help-dialog') ?? false
const isUpdate = () => dialog()?.classList.contains('update-dialog') ?? false

/** v1.0.0부터 쓰던 사람처럼, 도움말을 본 기록만 남겨 둔다. */
function rememberHelpOnly() {
  localStorage.setItem('example-editor:help-shown', 'true')
}

function toolbarButton(label: string): HTMLButtonElement {
  return [...document.querySelectorAll<HTMLButtonElement>('#toolbar button')].find(
    ({ textContent }) => textContent === label,
  )!
}

function answer(label: string) {
  ;[...dialog()!.querySelectorAll('button')]
    .find(({ textContent }) => textContent === label)!
    .click()
}

it('처음 열면 업데이트 알림 없이 도움말만 나오고, 다시 열면 아무것도 나오지 않는다', async () => {
  await openPage()
  expect(isHelp()).toBe(true)
  expect(dialogCount()).toBe(1)
  // 닫지 않고 새로 고쳐도 이미 보여 준 것이다.
  await openPage()
  expect(dialog()).toBeNull()
})

it('도움말을 본 기록만 있으면 업데이트 알림이 한 번 나오고, 다시 열면 나오지 않는다', async () => {
  rememberHelpOnly()
  await openPage()
  expect(isUpdate()).toBe(true)
  expect(dialogCount()).toBe(1)
  answer('닫기')
  expect(document.activeElement).toBe(document.querySelector('.tiptap'))
  await openPage()
  expect(dialog()).toBeNull()
})

it('1.1.0까지만 본 PC에서는 새 기능이 들어간 최신 버전만 한 번 나오고, 지난 것은 [업데이트 내역]에서 본다', async () => {
  rememberHelpOnly()
  localStorage.setItem('example-editor:update-seen', '1.1.0')
  await openPage()
  expect(isUpdate()).toBe(true)
  const shown = [...dialog()!.querySelectorAll('h3')].map(({ textContent }) => textContent)
  expect(shown).toEqual([`${findAnnouncedNote(UPDATE_NOTES)!.version} 버전`])
  answer('닫기')
  await openPage()
  expect(dialog()).toBeNull()

  toolbarButton('업데이트 내역').click()
  await vi.waitFor(() => expect(dialog()).not.toBeNull())
  expect(dialog()!.querySelectorAll('details')).toHaveLength(UPDATE_NOTES.length)
  answer('닫기')
})

it('새 기능이 들어간 최신 버전까지 알린 PC에서는 고침만 한 버전으로 바뀌어도 알림이 나오지 않는다', async () => {
  rememberHelpOnly()
  localStorage.setItem('example-editor:update-seen', findAnnouncedNote(UPDATE_NOTES)!.version)
  await openPage()
  expect(dialog()).toBeNull()
})

it('업데이트 알림은 복구를 묻고 더 남았다고 알린 다음에 나온다', async () => {
  rememberHelpOnly()
  keep('하나')
  keep('둘')
  await openPage()
  expect(isUpdate()).toBe(false)
  answer('복구하기')
  await vi.waitFor(() => expect(dialog()?.textContent).toContain('더 남아 있습니다'))
  expect(isUpdate()).toBe(false)
  answer('확인')
  await vi.waitFor(() => expect(isUpdate()).toBe(true))
  expect(dialogCount()).toBe(1)
  answer('닫기')
  expect(document.activeElement).toBe(document.querySelector('.tiptap'))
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

it.each(['getItem', 'setItem'] as const)(
  '도움말을 본 기록이 있어도 브라우저가 %s을 막으면 알림 없이 바로 편집할 수 있다',
  async (method) => {
    rememberHelpOnly()
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new DOMException('막힘', 'SecurityError')
    })
    await openPage()
    expect(dialog()).toBeNull()
    expect(document.querySelector('[inert]')).toBeNull()
  },
)

it('줄 번호는 처음에 켜져 있고, 끄면 다시 열어도 꺼져 있다', async () => {
  const layer = () => document.querySelector('.line-numbers')
  const button = () => toolbarButton('줄 번호')
  rememberHelpOnly()
  await openPage()
  answer('닫기')
  expect(button().getAttribute('aria-pressed')).toBe('true')
  expect(layer()?.getAttribute('aria-hidden')).toBe('true')
  button().click()
  expect(layer()).toBeNull()
  await openPage()
  expect(button().getAttribute('aria-pressed')).toBe('false')
  expect(layer()).toBeNull()
  button().click()
  expect(layer()).not.toBeNull()
})
