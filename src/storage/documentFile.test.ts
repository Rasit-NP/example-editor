import { undoDepth } from '@tiptap/pm/history'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Source } from '../bibliography/source'
import { putSource, removeSource } from '../editor/bibliography'
import {
  getNumberingSettings,
  onNumberingSettingsChange,
  setNumberingSettings,
} from '../editor/exampleNumbering'
import { TestEditor } from '../editor/testEditor'
import { DEFAULT_NUMBERING_SETTINGS, type NumberingSettings } from '../numbering/numbering'
import { createDocumentFile, type DocumentFile } from './documentFile'
import { serializeDocument } from './documentFormat'
import { DEFAULT_DOCUMENT_SETTINGS } from './documentSettings'
import { MemoryFiles } from './memoryFiles'

const LINES = [
  '본문 [(1)] [(2나)] [(9)]',
  '(1) 하나/둘째 줄 [(2)]',
  '(2) ',
  '가. 첫째/줄 [(2나)]',
  '나. 둘째',
  '',
]
const custom: NumberingSettings = { ...DEFAULT_NUMBERING_SETTINGS, labelScheme: 'roman' }
const customSettings = { ...DEFAULT_DOCUMENT_SETTINGS, numbering: custom }

/** 문헌이 없는 문서의 속성 */
const attrs = { bibliography: [] }

const opened: TestEditor[] = []
let files: MemoryFiles
const prompts = {
  confirmDiscard: vi.fn<() => Promise<boolean>>(),
  confirmOverwrite: vi.fn<(name: string) => Promise<boolean>>(),
  notify: vi.fn<(message: string) => Promise<void>>(),
}

beforeEach(() => {
  files = new MemoryFiles()
  prompts.confirmDiscard.mockReset().mockResolvedValue(true)
  prompts.confirmOverwrite.mockReset().mockResolvedValue(true)
  prompts.notify.mockReset().mockResolvedValue()
})

afterEach(() => {
  for (const test of opened.splice(0)) test.destroy()
})

/** 파일을 다루는 새 창을 하나 띄운다. 파일은 창끼리 함께 쓴다. */
function start(...lines: string[]): { test: TestEditor; file: DocumentFile } {
  const test = new TestEditor(...lines)
  opened.push(test)
  return { test, file: createDocumentFile(test.editor, files, prompts) }
}

async function saveAs(file: DocumentFile, name: string) {
  files.choice = name
  await file.saveAs()
}

async function openFile(file: DocumentFile, name: string) {
  files.choice = name
  await file.open()
}

const textOf = (test: TestEditor) => test.lines().map((line) => line.replaceAll('|', ''))

/** 파일에 담긴 문서를 새 창에서 열어 읽는다. */
async function linesIn(name: string): Promise<string[]> {
  const { test, file } = start()
  await openFile(file, name)
  return textOf(test)
}

function expectNothingAsked() {
  expect(prompts.confirmDiscard).not.toHaveBeenCalled()
  expect(prompts.confirmOverwrite).not.toHaveBeenCalled()
  expect(prompts.notify).not.toHaveBeenCalled()
}

describe('저장하고 다시 열기', () => {
  it('문서와 설정, id가 그대로이고 참조가 같은 대상을 가리킨다', async () => {
    const first = start(...LINES)
    first.test.editor.commands.setTextSelection({ from: 1, to: 2 })
    first.test.editor.commands.toggleMark('bold')
    first.test.editor.commands.toggleMark('underline')
    setNumberingSettings(first.test.editor, custom)
    await saveAs(first.file, '논문.yemun')

    const second = start()
    await openFile(second.file, '논문.yemun')
    expect(second.test.editor.getJSON()).toEqual(first.test.editor.getJSON())
    expect(second.test.ids()).toEqual(first.test.ids())
    expect(textOf(second.test)).toEqual(textOf(first.test))
    expect(second.test.lines()[0]).toBe('|본문 [(1)] [(2b)] [(??)]')
    expect(getNumberingSettings(second.test.editor.state)).toEqual(custom)
    expect(second.file.getState()).toMatchObject({
      file: { ref: { name: '논문.yemun' }, savedAt: new Date(2026, 0, 2, 3, 4) },
      isDirty: false,
    })
    expectNothingAsked()
  })

  it('파일에는 번호와 참조의 글자를 담지 않는다', async () => {
    const { file } = start(...LINES)
    await saveAs(file, '논문.yemun')
    const text = files.contents.get('논문.yemun')!
    for (const shown of ['(1)', '(2나)', '(??)', '가.']) expect(text).not.toContain(shown)
  })

  it('같은 파일을 두 번 저장하면 그 파일만 갱신한다', async () => {
    const { test, file } = start('하나|')
    await saveAs(file, '논문.yemun')
    files.choice = '다른 파일.yemun'
    test.type('둘')
    await file.save()
    expect([...files.contents.keys()]).toEqual(['논문.yemun'])
    expect(await linesIn('논문.yemun')).toEqual(['하나둘'])
    expectNothingAsked()
  })

  it('처음 저장할 때는 파일을 고르고, 그만두면 아무 일도 하지 않는다', async () => {
    const { file } = start('하나|')
    await file.save()
    expect(files.calls).toEqual(['chooseToSave 새 문서.yemun'])
    expect(file.getState()).toEqual({ file: null, isDirty: false, isSaving: false })

    files.choice = '이미 있는 파일.yemun'
    files.contents.set('이미 있는 파일.yemun', '다른 내용')
    await file.save()
    expect(await linesIn('이미 있는 파일.yemun')).toEqual(['하나'])
    expectNothingAsked()
  })

  it('다른 이름으로 저장하면 그다음부터 새 파일에만 저장한다', async () => {
    const { test, file } = start('하나|')
    await saveAs(file, '원래.yemun')
    await saveAs(file, '새것.yemun')
    test.type('둘')
    await file.save()
    expect(await linesIn('원래.yemun')).toEqual(['하나'])
    expect(await linesIn('새것.yemun')).toEqual(['하나둘'])
    expect(files.calls).toContain('chooseToSave 원래.yemun')
    expectNothingAsked()
  })
})

describe('저장하지 않은 변경', () => {
  it('글을 바꾸면 생기고 저장하면 사라진다', async () => {
    const { test, file } = start('하나|')
    const isDirty = () => file.getState().isDirty
    expect(isDirty()).toBe(false)
    test.type('둘')
    expect(isDirty()).toBe(true)
    await saveAs(file, '논문.yemun')
    expect(isDirty()).toBe(false)
    test.type('셋')
    expect(isDirty()).toBe(true)
  })

  it('저장한 다음의 편집을 실행 취소하면 사라진다', async () => {
    const { test, file } = start('(1) 하나|')
    await saveAs(file, '논문.yemun')
    test.press('Enter', { ctrlKey: true })
    expect(file.getState().isDirty).toBe(true)
    test.undo()
    expect(file.getState().isDirty).toBe(false)
  })

  it('설정을 바꿔도 생기고, 되돌리면 사라진다', () => {
    const { test, file } = start('하나|')
    const listener = vi.fn()
    file.onChange(listener)
    setNumberingSettings(test.editor, custom)
    expect(file.getState().isDirty).toBe(true)
    expect(listener).toHaveBeenCalled()
    setNumberingSettings(test.editor, DEFAULT_NUMBERING_SETTINGS)
    expect(file.getState().isDirty).toBe(false)
  })

  it('저장하는 동안 편집한 것은 남고, 파일에는 저장을 시작할 때의 내용이 담긴다', async () => {
    const { test, file } = start('하나|')
    files.beforeWrite = () => {
      expect(file.getState().isSaving).toBe(true)
      test.type('둘')
    }
    await saveAs(file, '논문.yemun')
    expect(file.getState()).toMatchObject({ isDirty: true, isSaving: false })
    expect(await linesIn('논문.yemun')).toEqual(['하나'])
  })

  it('저장하는 동안 또 저장하면 끝난 다음에 나머지를 저장한다', async () => {
    const { test, file } = start('하나|')
    files.beforeWrite = async () => {
      files.beforeWrite = null
      test.type('둘')
      await file.save()
      await file.saveAs()
      await file.open()
    }
    await saveAs(file, '논문.yemun')
    expect(files.calls.filter((call) => /choose|write/.test(call))).toEqual([
      'chooseToSave 새 문서.yemun',
      'write 논문.yemun',
      'write 논문.yemun',
    ])
    expect(file.getState().isDirty).toBe(false)
    expect(await linesIn('논문.yemun')).toEqual(['하나둘'])
    expectNothingAsked()
  })

  it('여는 중에는 저장하지 않는다', async () => {
    const saved = start('파일의 글')
    await saveAs(saved.file, '논문.yemun')
    const { test, file } = start('쓰던 글')
    files.calls.length = 0
    files.beforeRead = () => file.save()
    await openFile(file, '논문.yemun')
    expect(files.calls).toEqual(['chooseToOpen', 'read 논문.yemun'])
    expect(textOf(test)).toEqual(['파일의 글'])
  })
})

describe('다른 곳에서 바뀐 파일', () => {
  let first: ReturnType<typeof start>
  let changed: string

  beforeEach(async () => {
    first = start('하나|')
    await saveAs(first.file, '논문.yemun')
    const other = start()
    await openFile(other.file, '논문.yemun')
    other.test.type('다른 곳 ')
    await other.file.save()
    changed = files.contents.get('논문.yemun')!
    expectNothingAsked()
  })

  it('그만두면 파일과 문서가 그대로이고 저장하지 않은 변경으로 남는다', async () => {
    prompts.confirmOverwrite.mockResolvedValue(false)
    expect(first.file.getState().isDirty).toBe(false)
    await first.file.save()
    expect(prompts.confirmOverwrite.mock.calls).toEqual([['논문.yemun']])
    expect(files.contents.get('논문.yemun')).toBe(changed)
    expect(first.test.lines()).toEqual(['하나|'])
    expect(first.file.getState().isDirty).toBe(true)

    await first.file.save()
    expect(prompts.confirmOverwrite).toHaveBeenCalledTimes(2)
  })

  it('덮어쓰면 저장되고 다음에는 묻지 않는다', async () => {
    await first.file.save()
    await first.file.save()
    expect(prompts.confirmOverwrite).toHaveBeenCalledTimes(1)
    expect(first.file.getState().isDirty).toBe(false)
    expect(await linesIn('논문.yemun')).toEqual(['하나'])
  })

  it('묻는 동안 또 바뀌면 다시 묻는다', async () => {
    prompts.confirmOverwrite.mockImplementationOnce(async () => {
      files.contents.set('논문.yemun', '또 바뀐 내용')
      return true
    })
    prompts.confirmOverwrite.mockResolvedValueOnce(false)
    await first.file.save()
    expect(files.contents.get('논문.yemun')).toBe('또 바뀐 내용')
  })

  it('글로 읽을 수 없게 바뀌었어도 묻고 덮어쓴다', async () => {
    files.contents.set('논문.yemun', null)
    await first.file.save()
    expect(prompts.confirmOverwrite).toHaveBeenCalledTimes(1)
    expect(await linesIn('논문.yemun')).toEqual(['하나'])
  })
})

describe('저장 실패', () => {
  let test: TestEditor
  let file: DocumentFile
  let before: string

  beforeEach(async () => {
    ;({ test, file } = start('하나|'))
    await saveAs(file, '논문.yemun')
    before = files.contents.get('논문.yemun')!
    files.calls.length = 0
  })

  it('쓰다가 실패하면 이유를 알리고 저장하지 않은 변경으로 남긴다', async () => {
    test.type('둘')
    const { file: previous } = file.getState()
    files.writeError = 'full'
    await file.save()
    expect(prompts.notify.mock.calls[0]?.[0]).toContain('공간이 부족합니다')
    expect(file.getState()).toEqual({ file: previous, isDirty: true, isSaving: false })
    expect(files.contents.get('논문.yemun')).toBe(before)

    files.writeError = null
    await file.save()
    expect(file.getState().isDirty).toBe(false)
    expect(prompts.confirmOverwrite).not.toHaveBeenCalled()
  })

  it('파일이 없어졌으면 알리고, 바뀐 것이 없었어도 저장하지 않은 변경으로 본다', async () => {
    files.contents.delete('논문.yemun')
    await file.save()
    expect(prompts.notify.mock.calls[0]?.[0]).toContain('찾을 수 없습니다')
    expect(files.contents.size).toBe(0)
    expect(file.getState().isDirty).toBe(true)
    await saveAs(file, '새것.yemun')
    expect(file.getState().isDirty).toBe(false)
  })

  it('쓰기 허용을 그만두면 아무 일도 하지 않고, 막혀 있으면 알린다', async () => {
    test.type('둘')
    files.permission = 'cancelled'
    await file.save()
    expectNothingAsked()
    files.permission = 'blocked'
    await file.save()
    expect(prompts.notify.mock.calls[0]?.[0]).toContain('막고 있습니다')
    expect(files.calls).toEqual(['requestWrite', 'requestWrite'])
    expect(file.getState().isDirty).toBe(true)
  })

  it('다른 이름으로 저장하다가 실패하면 원래 파일을 계속 쓴다', async () => {
    files.writeError = 'unknown'
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await saveAs(file, '새것.yemun')
    expect(prompts.notify.mock.calls[0]?.[0]).toContain("'새것.yemun' 파일에 저장하지 못했습니다")
    expect(file.getState()).toMatchObject({ file: { ref: { name: '논문.yemun' } }, isDirty: false })
  })

  it('쓰던 파일을 다시 골라 저장하다가 실패하면, 파일이 비었으므로 저장하지 않은 변경으로 본다', async () => {
    files.writeError = 'locked'
    await saveAs(file, '논문.yemun')
    expect(files.contents.get('논문.yemun')).toBe('')
    expect(file.getState().isDirty).toBe(true)

    files.writeError = null
    await file.save()
    expect(prompts.confirmOverwrite).not.toHaveBeenCalled()
    expect(files.contents.get('논문.yemun')).toBe(before)
  })
})

describe('열기', () => {
  let target: TestEditor

  beforeEach(async () => {
    const saved = start(...LINES)
    target = saved.test
    setNumberingSettings(target.editor, custom)
    await saveAs(saved.file, '논문.yemun')
    files.calls.length = 0
  })

  it('실행 취소해도 이전 문서가 돌아오지 않는다', async () => {
    const { test, file } = start('이전 |글')
    test.type('더 쓴 ')
    await openFile(file, '논문.yemun')
    expect(undoDepth(test.editor.state)).toBe(0)
    test.undo()
    test.redo()
    expect(textOf(test)).toEqual(textOf(target))
    expect(file.getState().isDirty).toBe(false)
  })

  it('Chrome이 따로 기억한 실행 취소가 새 글을 고치지 않게, 화면의 요소를 모두 새로 만든다', async () => {
    const { test, file } = start('본문', '(1) 하나', '가. 첫째')
    const nodesIn = () => {
      const walker = document.createTreeWalker(test.dom)
      const nodes: Node[] = []
      while (walker.nextNode()) nodes.push(walker.currentNode)
      return nodes
    }
    const before = nodesIn()
    await openFile(file, '논문.yemun')
    expect(nodesIn().filter((node) => before.includes(node))).toEqual([])
  })

  it('참조 중이던 예문이 사라져도 삭제 경고가 뜨지 않고, 떠 있던 참조 목록은 닫힌다', async () => {
    const { test, file } = start('[(1)] |', '(1) 예문')
    test.press('k', { ctrlKey: true, code: 'KeyK' })
    expect(document.querySelector('.reference-popup')).not.toBeNull()
    await openFile(file, '논문.yemun')
    expect(test.dialog()).toBeNull()
    expect(document.querySelector('.reference-popup')).toBeNull()
    expect(textOf(test)).toEqual(textOf(target))
  })

  it('표기 설정이 바뀐 것을 알린다', async () => {
    const { test, file } = start('이전 글')
    const listener = vi.fn()
    onNumberingSettingsChange(test.editor, listener)
    await openFile(file, '논문.yemun')
    expect(listener.mock.calls).toEqual([[custom]])
  })

  it('연 다음에도 편집과 번호 매기기, 삭제 경고가 그대로 동작한다', async () => {
    const { test, file } = start()
    await openFile(file, '논문.yemun')
    test.click('(1)')
    test.press('Delete')
    expect(test.question()).toContain('1군데')
    test.answer('지우기')
    expect(test.lines()[0]).toContain('본문 [(??)] [(1b)]')
    test.undo()
    expect(file.getState().isDirty).toBe(false)
  })

  it('저장하지 않은 변경이 있으면 파일을 고르기 전에 묻고, 그만두면 고르지 않는다', async () => {
    const { test, file } = start('이전 글|')
    test.type('!')
    prompts.confirmDiscard.mockResolvedValueOnce(false)
    await openFile(file, '논문.yemun')
    expect(files.calls).toEqual([])
    expect(test.lines()).toEqual(['이전 글!|'])

    await openFile(file, '논문.yemun')
    expect(prompts.confirmDiscard).toHaveBeenCalledTimes(2)
    expect(textOf(test)).toEqual(textOf(target))
  })

  it('파일을 읽는 동안 더 쓴 글은 묻지 않고 버리지 않는다', async () => {
    const { test, file } = start('이전 글|')
    files.beforeRead = () => test.type('!')
    prompts.confirmDiscard.mockResolvedValueOnce(false)
    await openFile(file, '논문.yemun')
    expect(prompts.confirmDiscard).toHaveBeenCalledTimes(1)
    expect(test.lines()).toEqual(['이전 글!|'])
    expect(file.getState().file).toBeNull()
  })

  it('파일 고르기를 그만두면 아무 일도 하지 않는다', async () => {
    const { test, file } = start('이전 글|')
    files.choice = null
    await file.open()
    expect(test.lines()).toEqual(['이전 글|'])
    expectNothingAsked()
  })

  const paragraph = (...content: object[]) => ({ type: 'paragraph', content })
  const text = { type: 'text', text: '글' }
  const broken: [string, string | null, string][] = [
    ['망가진 파일', '{"format":', '파일이 망가졌습니다'],
    ['글이 아닌 파일', null, '문서가 아니거나'],
    ['빈 파일', '', '비어 있습니다'],
    ...(
      [
        ['모르는 요소', { type: 'doc', attrs, content: [{ type: 'table' }] }],
        [
          '모르는 서식',
          { type: 'doc', attrs, content: [paragraph({ ...text, marks: [{ type: 'em' }] })] },
        ],
        [
          '모르는 속성',
          { type: 'doc', attrs, content: [{ ...paragraph(text), attrs: { align: 'left' } }] },
        ],
        ['자리가 잘못된 요소', { type: 'doc', attrs, content: [paragraph({ type: 'hardBreak' })] }],
        ['빈 문서', { type: 'doc', attrs }],
        ['참고문헌이 없는 문서', { type: 'doc', content: [paragraph(text)] }],
        [
          '망가진 참고문헌',
          {
            type: 'doc',
            attrs: { bibliography: [{ id: 'a', type: 'book', title: '제목' }] },
            content: [paragraph(text)],
          },
        ],
        [
          '망가진 인용',
          {
            type: 'doc',
            attrs,
            content: [paragraph({ type: 'citation', attrs: { cited: ['a'], style: 'narrative' } })],
          },
        ],
        [
          '모르는 모양의 인용',
          {
            type: 'doc',
            attrs,
            content: [paragraph({ type: 'citation', attrs: { cited: [], style: 'footnote' } })],
          },
        ],
        ['문서가 아닌 요소', paragraph(text)],
        ['없는 내용', null],
      ] as [string, object][]
    ).map(([name, document]): [string, string, string] => [
      name,
      serializeDocument(document, customSettings),
      '읽을 수 없는 내용',
    ]),
  ]
  it.each(broken)('%s이면 이유를 알리고 쓰던 문서와 파일을 그대로 둔다', async (_name, content, reason) => {
    const { test, file } = start('이전 글|')
    await saveAs(file, '쓰던 파일.yemun')
    const state = file.getState()
    const { state: editorState } = test.editor
    files.contents.set('이상한 파일.yemun', content)
    await openFile(file, '이상한 파일.yemun')
    expect(prompts.notify).toHaveBeenCalledTimes(1)
    expect(prompts.notify.mock.calls[0]?.[0]).toContain("'이상한 파일.yemun'")
    expect(prompts.notify.mock.calls[0]?.[0]).toContain(reason)
    expect(test.editor.state).toBe(editorState)
    expect(file.getState()).toEqual(state)
  })

  it('id가 없거나 겹치면 글을 그대로 두고 고친 것을 알린다', async () => {
    const example = (id: string | null, content: string) => ({
      type: 'example',
      attrs: { id },
      content: [{ type: 'exampleText', content: [{ type: 'text', text: content }] }],
    })
    const reference = { type: 'reference', attrs: { targetIds: ['a'] } }
    const document = {
      type: 'doc',
      attrs,
      content: [paragraph(reference), example('a', '하나'), example('a', '둘'), example(null, '셋')],
    }
    files.contents.set('겹친 파일.yemun', serializeDocument(document, customSettings))
    const { test, file } = start()
    await openFile(file, '겹친 파일.yemun')
    expect(textOf(test)).toEqual(['[(1)]', '(1) 하나', '(2) 둘', '(3) 셋'])
    expect(test.ids()[0]).toBe('a')
    expect(new Set(test.ids()).size).toBe(3)
    expect(prompts.notify.mock.calls[0]?.[0]).toContain('2개')
    expect(file.getState().isDirty).toBe(true)
  })

  it('설정만 읽을 수 없으면 기본 설정으로 열고 알린다', async () => {
    const content = JSON.parse(files.contents.get('논문.yemun')!)
    files.contents.set('논문.yemun', JSON.stringify({ ...content, settings: {} }))
    const { test, file } = start()
    setNumberingSettings(test.editor, { ...custom, exampleFormat: '<{n}>' })
    await openFile(file, '논문.yemun')
    expect(test.lines()[1]).toBe('(1) 하나/둘째 줄 [(2)]')
    expect(getNumberingSettings(test.editor.state)).toEqual(DEFAULT_NUMBERING_SETTINGS)
    expect(prompts.notify.mock.calls[0]?.[0]).toContain('기본 설정')
    expect(file.getState().isDirty).toBe(true)
  })
})

describe('조사 자동 맞춤', () => {
  /** 참조 뒤의 조사가 틀린 문서. 로마자 기호로 읽으면 (1a)는 받침이 없고 (1m)은 받침이 있다. */
  function wrongJosa(): string {
    const paragraph = (...content: object[]) => ({ type: 'paragraph', content })
    const reference = (id: string) => ({ type: 'reference', attrs: { targetIds: [id] } })
    const subExample = (id: string) => ({ type: 'subExample', attrs: { id } })
    const document = {
      type: 'doc',
      attrs,
      content: [
        paragraph(
          reference('a'),
          { type: 'text', text: '은 ' },
          reference('m'),
          { type: 'text', text: '는' },
        ),
        {
          type: 'example',
          attrs: { id: 'x' },
          content: [{ type: 'exampleText' }, ...'abcdefghijklm'.split('').map(subExample)],
        },
      ],
    }
    return serializeDocument(document, customSettings)
  }

  it('파일을 열 때 틀린 조사를 고치고, 알리지 않고 저장하지 않은 변경으로 표시한다', async () => {
    files.contents.set('조사.yemun', wrongJosa())
    const { test, file } = start()
    await openFile(file, '조사.yemun')
    expect(textOf(test)[0]).toBe('[(1a)]는 [(1m)]은')
    expect(file.getState().isDirty).toBe(true)
    expect(prompts.notify).not.toHaveBeenCalled()
    expect(undoDepth(test.editor.state)).toBe(0)
  })

  it('복구할 때도 틀린 조사를 고친다', () => {
    const { test, file } = start()
    file.restore(wrongJosa(), null)
    expect(textOf(test)[0]).toBe('[(1a)]는 [(1m)]은')
    expect(file.getState().isDirty).toBe(true)
  })

  it('고칠 조사가 없으면 저장하지 않은 변경이 없다', async () => {
    const first = start('[(1)]은 [(2)]는', '(1) 하나', '(2) 둘')
    await saveAs(first.file, '맞는 조사.yemun')
    const { test, file } = start()
    await openFile(file, '맞는 조사.yemun')
    expect(textOf(test)[0]).toBe('[(1)]은 [(2)]는')
    expect(file.getState().isDirty).toBe(false)
  })
})

describe('묶음·범위 참조와 버전 1 파일', () => {
  /** 버전 1의 프로그램이 `LINES`의 문서를 저장했을 때의 글 */
  function versionOneFile(): string {
    const paragraph = (...content: object[]) => ({ type: 'paragraph', content })
    const text = (value: string) => ({ type: 'text', text: value })
    const reference = (targetId: string) => ({ type: 'reference', attrs: { targetId } })
    return JSON.stringify({
      format: 'example-editor',
      version: 1,
      settings: {
        labelScheme: 'syllable',
        exampleFormat: '({n})',
        subExampleFormat: '{s}.',
        exampleReferenceFormat: '({n})',
        subExampleReferenceFormat: '({n}{s})',
      },
      document: {
        type: 'doc',
        content: [
          paragraph(reference('x'), text('은 '), reference('y2'), text(' '), reference('gone')),
          {
            type: 'example',
            attrs: { id: 'x' },
            content: [
              {
                type: 'exampleText',
                content: [text('하나'), { type: 'hardBreak' }, reference('y')],
              },
            ],
          },
          {
            type: 'example',
            attrs: { id: 'y' },
            content: [
              { type: 'exampleText' },
              { type: 'subExample', attrs: { id: 'y1' }, content: [text('첫째')] },
              { type: 'subExample', attrs: { id: 'y2' }, content: [text('둘째')] },
            ],
          },
        ],
      },
    })
  }
  const versionOneLines = ['[(1)]은 [(2나)] [(??)]', '(1) 하나/[(2)]', '(2) ', '가. 첫째', '나. 둘째']

  it('버전 1 파일을 그대로 열고, 저장하면 버전 3으로 쓰고 다시 열어도 같다', async () => {
    files.contents.set('옛 파일.yemun', versionOneFile())
    const { test, file } = start()
    await openFile(file, '옛 파일.yemun')
    expect(textOf(test)).toEqual(versionOneLines)
    expect(file.getState().isDirty).toBe(false)
    expect(prompts.notify).not.toHaveBeenCalled()
    expect(getNumberingSettings(test.editor.state)).toEqual(DEFAULT_NUMBERING_SETTINGS)

    await file.save()
    const saved = JSON.parse(files.contents.get('옛 파일.yemun')!)
    expect(saved.version).toBe(3)
    expect(saved.document.attrs).toEqual({ bibliography: [] })
    expect(saved.document.content[0].content[0].attrs).toEqual({ targetIds: ['x'] })
    expect(await linesIn('옛 파일.yemun')).toEqual(versionOneLines)
  })

  it('버전 1 파일의 복구본도 복구한다', () => {
    const { test, file } = start()
    file.restore(versionOneFile(), null)
    expect(textOf(test)).toEqual(versionOneLines)
    expect(file.getState().isDirty).toBe(true)
  })

  it('인용은 저장하고 다시 열거나 복구해도 그대로이고, 지운 문헌은 저장 전에 되돌릴 수 있다', async () => {
    const book = (id: string, name: string, year: string): Source => {
      return { id, type: 'book', authors: [{ name, given: '' }], year, title: '제목' }
    }
    const first = start('|', '(1) 하나')
    putSource(first.test.editor, book('kim', '김철수', '2010'))
    putSource(first.test.editor, book('lee', '이영희', '2015'))
    first.test.cite(['kim', 'lee:7'], 'parenthetical')
    removeSource(first.test.editor, 'lee')
    expect(textOf(first.test)[0]).toBe('[(김철수 2010)]')
    await saveAs(first.file, '지운 인용.yemun')
    expect(await linesIn('지운 인용.yemun')).toEqual(['[(김철수 2010)]', '(1) 하나'])
    expect(JSON.parse(files.contents.get('지운 인용.yemun')!).version).toBe(3)

    first.test.undo()
    expect(textOf(first.test)[0]).toBe('[(김철수 2010, 이영희 2015: 7)]')
    await saveAs(first.file, '인용.yemun')
    expect(await linesIn('인용.yemun')).toEqual(['[(김철수 2010, 이영희 2015: 7)]', '(1) 하나'])

    const recovered = start()
    recovered.file.restore(files.contents.get('인용.yemun')!, null)
    expect(textOf(recovered.test)[0]).toBe('[(김철수 2010, 이영희 2015: 7)]')
  })

  it('묶음·범위 참조와 그 설정을 저장하고 다시 열어도 그대로다', async () => {
    const lines = ['[(1)+(2)+(3)]는 [(4가)+(4나)]', '(1) 하나', '(2) 둘', '(3) 셋', '(4) ', '가. 넷']
    lines.push('나. 다섯')
    const first = start(...lines)
    const settings = { ...DEFAULT_NUMBERING_SETTINGS, rangeSymbol: '–', pairStyle: 'range' as const }
    setNumberingSettings(first.test.editor, settings)
    expect(textOf(first.test)[0]).toBe('[(1)–(3)]은 [(4가–나)]')
    await saveAs(first.file, '묶음.yemun')

    const { test, file } = start()
    await openFile(file, '묶음.yemun')
    expect(textOf(test)).toEqual(textOf(first.test))
    expect(getNumberingSettings(test.editor.state)).toEqual(settings)
    expect(test.editor.state.doc.toJSON()).toEqual(first.test.editor.state.doc.toJSON())
    expect(test.editor.state.doc.toJSON()).toEqual(first.test.editor.state.doc.toJSON())
    expect(file.getState().isDirty).toBe(false)
  })
})
