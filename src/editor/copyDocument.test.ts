import { undoDepth } from '@tiptap/pm/history'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocumentFile } from '../storage/documentFile'
import { MemoryFiles } from '../storage/memoryFiles'
import { putSource } from './bibliography'
import { TestClipboard, TestEditor } from './testEditor'
import { createToolbar } from './toolbar'

describe('[전체 복사]', () => {
  let test: TestEditor
  let toolbar: HTMLElement
  /** 마지막으로 복사된 것. 복사하지 않았으면 null이다. */
  let copied: TestClipboard | null

  beforeEach(() => {
    vi.useFakeTimers()
    copied = null
    // jsdom에는 복사 명령이 없다. 브라우저처럼 초점이 있는 곳에 이벤트를 보낸다.
    document.execCommand = () => {
      const clipboardData = new TestClipboard()
      const event = new Event('copy', { bubbles: true, cancelable: true })
      document.activeElement!.dispatchEvent(Object.assign(event, { clipboardData }))
      if (event.defaultPrevented) copied = clipboardData
      return event.defaultPrevented
    }
    toolbar = document.createElement('div')
    document.body.append(toolbar)
  })

  afterEach(() => {
    vi.useRealTimers()
    Reflect.deleteProperty(document, 'execCommand')
    test.dialog()?.remove()
    test.destroy()
    toolbar.remove()
  })

  function open(...lines: string[]) {
    test = new TestEditor(...lines)
    createToolbar(toolbar, test.editor)
  }

  async function copyAll() {
    const buttons = [...toolbar.querySelectorAll('button')]
    buttons.find(({ textContent }) => textContent === '전체 복사')!.click()
    await vi.advanceTimersByTimeAsync(0)
  }

  async function answer(label: '그대로 복사' | '취소') {
    test.answer(label)
    await vi.advanceTimersByTimeAsync(0)
  }

  const status = () => toolbar.querySelector('[role=status]')!.textContent

  it('선택한 것과 상관없이 문서 전체를 복사하고 잠시 알린다', async () => {
    open('본문 |[(1가)]|은', '(1) ', '가. 하나', '(2) 둘')
    await copyAll()
    expect(copied?.getData('text/plain')).toBe('본문 (1가)은\r\n\t(1)\t가. 하나\r\n\t(2)\t둘')
    expect(copied?.getData('text/html')).toContain('\t(1)\t가. 하나</p>')
    expect(status()).toBe('복사했습니다')
    expect(test.dialog()).toBeNull()

    await vi.advanceTimersByTimeAsync(4000)
    await copyAll()
    await vi.advanceTimersByTimeAsync(4000)
    expect(status()).toBe('복사했습니다')
    await vi.advanceTimersByTimeAsync(1000)
    expect(status()).toBe('')
  })

  it('문서, 선택, 실행 취소 기록, 저장하지 않은 변경의 표시를 바꾸지 않는다', async () => {
    open('문단', '(1) 하나|')
    const file = createDocumentFile(test.editor, new MemoryFiles(), {
      confirmDiscard: async () => true,
      confirmOverwrite: async () => true,
      notify: async () => {},
    })
    const { isDirty } = file.getState()
    test.click('(1)')
    const { doc, selection } = test.editor.state
    const depth = undoDepth(test.editor.state)
    await copyAll()
    expect(copied).not.toBeNull()
    expect(test.editor.state.doc).toBe(doc)
    expect(test.editor.state.selection.eq(selection)).toBe(true)
    expect(undoDepth(test.editor.state)).toBe(depth)
    expect(file.getState().isDirty).toBe(isDirty)
    expect(document.activeElement).toBe(test.dom)
  })

  it('끝난 다음의 Ctrl+C는 선택한 것만 복사한다', async () => {
    open('|하나|', '둘')
    await copyAll()
    expect(test.copy().getData('text/plain')).toBe('하나')
  })

  it('이 편집기에 붙이면 번호가 글자가 아니라 예문으로 들어간다', async () => {
    open('(1) 하나', '가. [(1)]|')
    await copyAll()
    test.paste(copied!)
    expect(test.lines()).toEqual(['(1) 하나', '가. [(1)]', '(2) 하나', '가. [(2)]|'])
  })

  it('오류 참조가 있으면 개수를 알리고, [그대로 복사]를 눌러야 복사한다', async () => {
    open('[(9)], [(8)]|', '(1) 하나')
    await copyAll()
    expect(test.question()).toContain('오류 참조가 2개 있습니다')
    expect(document.activeElement?.textContent).toBe('취소')
    await answer('취소')
    expect(copied).toBeNull()
    expect(status()).toBe('')
    expect(document.activeElement).toBe(test.dom)

    await copyAll()
    await answer('그대로 복사')
    expect(copied?.getData('text/plain')).toBe('(??), (??)\r\n\t(1)\t하나')
    expect(status()).toBe('복사했습니다')
  })

  it.each([
    ['인용만', '|', '오류 인용이 1개 있습니다'],
    ['참조와 인용이', '[(9)]|', '오류 참조와 인용이 2개 있습니다'],
  ])('%s 오류여도 알린다', async (_name, line, question) => {
    open(line)
    test.cite('없는 문헌')
    await copyAll()
    expect(test.question()).toContain(question)
    await answer('그대로 복사')
    expect(copied?.getData('text/plain')).toContain('(??)')
  })

  it('인용을 화면에 보이는 글자로 담고, 고칠 것이 없으면 묻지 않는다', async () => {
    open('|', '(1) 하나')
    const authors = [{ name: '김철수', given: '' }]
    for (const id of ['가', '나']) {
      putSource(test.editor, { id, type: 'book', authors, year: '2010', title: id })
    }
    test.cite('나:35')
    test.putCursor('하나')
    test.cite(['가', '나'], 'parenthetical')
    await copyAll()
    expect(test.dialog()).toBeNull()
    expect(copied?.getData('text/plain')).toBe(
      '김철수(2010b: 35)\r\n\t(1)\t하나(김철수 2010a, 2010b)',
    )
  })

  it.each([
    ['브라우저가 거절하면', () => false],
    ['이벤트 없이 끝나면', () => true],
    [
      '오류가 나면',
      () => {
        throw new Error()
      },
    ],
  ])('%s 복사했다고 하지 않고 알린다', async (_name, execCommand) => {
    open('하나|')
    document.execCommand = execCommand
    await copyAll()
    expect(status()).toBe('')
    expect(test.question()).toContain('복사하지 못했습니다')
    test.answer('확인')
    expect(document.activeElement).toBe(test.dom)
  })

  it('조합 중이던 글자까지 복사한다', async () => {
    open('(1) |')
    const composition = test.compose('밥')
    // 브라우저는 초점을 잃을 때 조합 중이던 글자를 확정한다.
    test.dom.addEventListener('blur', () => composition.end(), { once: true })
    await copyAll()
    await vi.advanceTimersByTimeAsync(50)
    expect(copied?.getData('text/plain')).toBe('\t(1)\t밥')
  })
})
