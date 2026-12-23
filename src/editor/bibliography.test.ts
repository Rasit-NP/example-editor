import { redoDepth, undoDepth } from '@tiptap/pm/history'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Source } from '../bibliography/source'
import { createDocumentFile, type DocumentFile } from '../storage/documentFile'
import { serializeDocument } from '../storage/documentFormat'
import { DEFAULT_DOCUMENT_SETTINGS } from '../storage/documentSettings'
import { MemoryFiles } from '../storage/memoryFiles'
import { getDocumentKey, getSources, putSource, removeSource } from './bibliography'
import { copyDocument } from './copyDocument'
import { getNumbering } from './exampleNumbering'
import { TestClipboard, TestEditor } from './testEditor'

const opened: TestEditor[] = []

function start(...lines: string[]): TestEditor {
  const test = new TestEditor(...lines)
  opened.push(test)
  return test
}

afterEach(() => {
  for (const test of opened.splice(0)) test.destroy()
})

function book(id: string, title = '제목'): Source {
  return { id, type: 'book', authors: [{ name: '김철수', given: '' }], year: '2010', title }
}

const titles = ({ editor }: TestEditor) => getSources(editor.state).map(({ title }) => title)

describe('실행 취소', () => {
  it('본문 편집과 섞여 있어도 차례대로 되돌리고 다시 실행한다', () => {
    const test = start('글|')
    test.type('하')
    putSource(test.editor, book('a', '가'))
    test.type('나')
    putSource(test.editor, book('a', '고침'))
    putSource(test.editor, book('b', '나'))
    test.type('다')
    removeSource(test.editor, 'a')

    const states: [string, (string | undefined)[]][] = [
      ['글하나다|', ['나']],
      ['글하나다|', ['고침', '나']],
      ['글하나|', ['고침', '나']],
      ['글하나|', ['고침']],
      ['글하나|', ['가']],
      ['글하|', ['가']],
      ['글하|', []],
      ['글|', []],
    ]
    const read = () => [test.lines()[0], titles(test)]
    expect(read()).toEqual(states[0])
    for (const state of states.slice(1)) {
      test.undo()
      expect(read()).toEqual(state)
    }
    for (const state of states.slice(0, -1).reverse()) {
      test.redo()
      expect(read()).toEqual(state)
    }
  })

  it('문헌만 되돌리거나 다시 실행하면 커서는 지금 자리에 있다', () => {
    const test = start('하나|', '둘')
    putSource(test.editor, book('a'))
    test.putCursor('둘')
    test.undo()
    expect(titles(test)).toEqual([])
    expect(test.lines()).toEqual(['하나', '둘|'])
    test.putCursor('하나', 1)
    test.redo()
    expect(titles(test)).toEqual(['제목'])
    expect(test.lines()).toEqual(['하|나', '둘'])
  })

  it('글을 모두 지워도 문헌은 남는다', () => {
    const test = start('글|')
    putSource(test.editor, book('a'))
    test.editor.commands.selectAll()
    test.press('Backspace')
    expect(test.lines()).toEqual(['|'])
    expect(titles(test)).toEqual(['제목'])
  })
})

describe('문헌만 바꿀 때', () => {
  it('번호, 참조, 조사, 선택과 쓰려던 글자 모양이 그대로다', () => {
    // 조사를 틀리게 쓰는 중이다. 커서가 떠나기 전에는 고치지 않는다.
    const test = start('[(2)]은|', '(1) 하나', '(2) 둘')
    test.editor.commands.toggleBold()
    const { state } = test.editor
    putSource(test.editor, book('a'))
    const check = () => {
      expect(test.lines()).toEqual(['[(2)]은|', '(1) 하나', '(2) 둘'])
      // 줄 번호는 이 맵이 새로 계산될 때만 다시 센다.
      expect(getNumbering(test.editor.state)).toBe(getNumbering(state))
      expect(test.editor.state.storedMarks).toEqual(state.storedMarks)
      expect(state.storedMarks).toHaveLength(1)
    }
    check()
    test.undo()
    check()
    test.redo()
    check()
  })

  it('통째로 선택한 예문과 끌어서 선택한 글이 그대로다', () => {
    const test = start('하|나 둘|', '(1) 예문')
    putSource(test.editor, book('a'))
    expect(test.lines()[0]).toBe('하|나 둘|')
    test.click('(1)')
    putSource(test.editor, book('b'))
    expect(test.selected()).toBe('(1)')
    test.undo()
    expect(test.selected()).toBe('(1)')
  })
})

it('[전체 복사]와 일부 복사의 결과는 문헌이 있어도 같다', async () => {
  const execCommand = vi.fn(() => {
    window.dispatchEvent(Object.assign(new Event('copy'), { clipboardData: clipboard }))
    return true
  })
  Object.assign(document, { execCommand })
  let clipboard = new TestClipboard()
  const read = async (test: TestEditor) => {
    clipboard = new TestClipboard()
    await copyDocument(test.editor)
    return [clipboard, test.copy()].map((data) => [
      data.getData('text/plain'),
      data.getData('text/html'),
    ])
  }
  const test = start('본|문| [(1)]는', '(1) 예문')
  const before = await read(test)
  putSource(test.editor, book('a'))
  expect(await read(test)).toEqual(before)
  expect(before[0]![0]).toContain('예문')
  Reflect.deleteProperty(document, 'execCommand')
})

describe('문서 파일', () => {
  const files = new MemoryFiles()
  const notify = vi.fn<(message: string) => Promise<void>>().mockResolvedValue()
  const prompts = {
    confirmDiscard: () => Promise.resolve(true),
    confirmOverwrite: () => Promise.resolve(true),
    notify,
  }
  const startFile = (...lines: string[]) => {
    const test = start(...lines)
    return { test, file: createDocumentFile(test.editor, files, prompts) }
  }
  const open = async (file: DocumentFile, name: string) => {
    files.choice = name
    await file.open()
  }
  const sources: Source[] = [
    book('a'),
    {
      id: 'b',
      type: 'foreignChapter',
      authors: [
        { name: 'Coleman', given: 'Linda' },
        { name: 'Kay', given: 'Paul' },
      ],
      year: '1981',
      title: 'Title',
      editors: [{ name: 'Smith', given: 'John' }],
      bookTitle: 'Book',
    },
  ]

  afterEach(() => notify.mockClear())

  it('문헌을 넣으면 저장하지 않은 변경이 되고, 저장하고 다시 열면 그대로다', async () => {
    const first = startFile('글|')
    files.choice = '논문.yemun'
    await first.file.saveAs()
    expect(first.file.getState().isDirty).toBe(false)
    for (const source of sources) putSource(first.test.editor, source)
    expect(first.file.getState().isDirty).toBe(true)
    first.test.undo()
    first.test.undo()
    expect(first.file.getState().isDirty).toBe(false)
    first.test.redo()
    first.test.redo()
    await first.file.save()
    expect(first.file.getState().isDirty).toBe(false)

    const { test, file } = startFile()
    const key = getDocumentKey(test.editor.state)
    await open(file, '논문.yemun')
    expect(getSources(test.editor.state)).toEqual(sources)
    expect(getDocumentKey(test.editor.state)).not.toBe(key)
    expect(file.getState().isDirty).toBe(false)
    expect(notify).not.toHaveBeenCalled()
    expect([undoDepth(test.editor.state), redoDepth(test.editor.state)]).toEqual([0, 0])
  })

  it('문헌이 없는 문서를 열면 쓰던 문헌이 남지 않는다', async () => {
    await saveEmpty('빈 문서.yemun')
    const { test, file } = startFile()
    putSource(test.editor, book('a'))
    await open(file, '빈 문서.yemun')
    expect(getSources(test.editor.state)).toEqual([])
  })

  async function saveEmpty(name: string) {
    const { file } = startFile('글')
    files.choice = name
    await file.saveAs()
  }

  it('비었거나 겹친 id는 새로 발급하고 알린다', async () => {
    const document = {
      type: 'doc',
      attrs: { bibliography: [book('a', '하나'), book('a', '둘'), book('', '셋')] },
      content: [{ type: 'paragraph' }],
    }
    files.contents.set('겹침.yemun', serializeDocument(document, DEFAULT_DOCUMENT_SETTINGS))
    const { test, file } = startFile()
    await open(file, '겹침.yemun')
    const ids = getSources(test.editor.state).map(({ id }) => id)
    expect(ids[0]).toBe('a')
    expect(new Set(ids).size).toBe(3)
    expect(ids).not.toContain('')
    expect(titles(test)).toEqual(['하나', '둘', '셋'])
    expect(notify.mock.calls[0]?.[0]).toContain('참고문헌이 2개')
    expect(file.getState().isDirty).toBe(true)
  })

  it('버전 2의 복구본은 문헌이 없는 문서로 복구한다', () => {
    const text = JSON.stringify({
      ...JSON.parse(serializeDocument({}, DEFAULT_DOCUMENT_SETTINGS)),
      version: 2,
      document: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: '옛 글' }] }],
      },
    })
    const { test, file } = startFile()
    file.restore(text, null)
    expect(test.lines()).toEqual(['|옛 글'])
    expect(getSources(test.editor.state)).toEqual([])
  })
})
