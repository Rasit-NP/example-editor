import { undoDepth } from '@tiptap/pm/history'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_BIBLIOGRAPHY_SETTINGS } from '../bibliography/settings'
import { setBibliographySettings } from '../editor/citationDisplay'
import { getNumberingSettings, setNumberingSettings } from '../editor/exampleNumbering'
import { TestEditor } from '../editor/testEditor'
import { DEFAULT_NUMBERING_SETTINGS, type NumberingSettings } from '../numbering/numbering'
import { createDocumentFile } from './documentFile'
import { parseDocument } from './documentFormat'
import { MemoryFiles } from './memoryFiles'
import { MemoryRecovery } from './memoryRecovery'
import { startRecovery } from './recovery'
import type { RecoveryCopy } from './recoveryStore'

const LINES = ['본문 [(1)] [(2나)] [(9)]', '(1) 하나/둘째 줄 [(2)]', '(2) ', '가. 첫째', '나. 둘째', '']
const custom: NumberingSettings = { ...DEFAULT_NUMBERING_SETTINGS, labelScheme: 'roman' }

const opened: TestEditor[] = []
let files: MemoryFiles
let memory: MemoryRecovery
const prompts = {
  confirmDiscard: vi.fn<() => Promise<boolean>>(),
  confirmOverwrite: vi.fn<(name: string) => Promise<boolean>>(),
  confirmRestore: vi.fn<(copy: RecoveryCopy) => Promise<boolean>>(),
  notify: vi.fn<(message: string) => Promise<void>>(),
}

beforeEach(() => {
  files = new MemoryFiles()
  memory = new MemoryRecovery()
  for (const prompt of [prompts.confirmDiscard, prompts.confirmOverwrite, prompts.confirmRestore]) {
    prompt.mockReset().mockResolvedValue(true)
  }
  prompts.notify.mockReset().mockResolvedValue()
})

afterEach(() => {
  for (const test of opened.splice(0)) test.destroy()
  vi.restoreAllMocks()
})

/** 앱을 연 탭을 하나 띄운다. 파일과 복구본은 탭끼리 함께 쓴다. */
async function openTab(...lines: string[]) {
  const test = new TestEditor(...lines)
  opened.push(test)
  const file = createDocumentFile(test.editor, files, prompts)
  const { store, crash } = memory.openTab()
  await startRecovery(test.editor, file, store, prompts)
  return {
    test,
    file,
    crash: async () => {
      await settle()
      crash()
    },
  }
}

/** 진행 중이던 일을 모두 마친다. */
const settle = () => new Promise((resolve) => setTimeout(resolve))
const textOf = (test: TestEditor) => test.lines().map((line) => line.replaceAll('|', ''))
const copies = () => [...memory.copies.values()] as RecoveryCopy[]
/** 남아 있는 복구본에 담긴 글 */
const keptTexts = () =>
  copies().map(({ text }) =>
    [...JSON.stringify(parseDocument(text).document).matchAll(/"text":"([^"]*)"/g)]
      .map(([, found]) => found)
      .join(''),
  )

type Tab = Awaited<ReturnType<typeof openTab>>
async function saveAs({ file }: Tab, name: string) {
  files.choice = name
  await file.saveAs()
  await settle()
}

describe('복구본 남기기', () => {
  it('편집할 때마다 남기고, 커서만 옮기면 다시 남기지 않는다', async () => {
    const { test } = await openTab()
    await settle()
    expect(memory.writes).toBe(0)
    test.type('하나')
    await settle()
    expect(keptTexts()).toEqual(['하나'])
    expect(copies()[0]!.file).toBeNull()
    const { writes } = memory
    test.editor.commands.setTextSelection(1)
    await settle()
    expect(memory.writes).toBe(writes)
  })

  it('남기는 동안 이어서 쓴 글도 마지막 것까지 남는다', async () => {
    const { test } = await openTab()
    memory.beforeWrite = () => {
      memory.beforeWrite = null
      test.type('둘셋')
    }
    test.type('하')
    await settle()
    expect(keptTexts()).toEqual(['하둘셋'])
    expect(memory.writes).toBe(2)
  })

  it('조합하고 있는 글자도 남긴다', async () => {
    const { test } = await openTab()
    const composition = test.compose('한')
    await settle()
    expect(keptTexts()).toEqual(['한'])
    composition.end()
  })

  it('설정만 바꿔도 남기고, 되돌리면 지운다', async () => {
    const { test } = await openTab()
    setNumberingSettings(test.editor, custom)
    await settle()
    expect(parseDocument(copies()[0]!.text).settings?.numbering).toEqual(custom)
    setNumberingSettings(test.editor, DEFAULT_NUMBERING_SETTINGS)
    await settle()
    expect(copies()).toEqual([])

    const bibliography = {
      ...DEFAULT_BIBLIOGRAPHY_SETTINGS,
      sourceTemplates: { book: '{저자}. {제목}.' },
    }
    setBibliographySettings(test.editor, bibliography)
    await settle()
    expect(parseDocument(copies()[0]!.text).settings?.bibliography).toEqual(bibliography)
    setBibliographySettings(test.editor, DEFAULT_BIBLIOGRAPHY_SETTINGS)
    await settle()
    expect(copies()).toEqual([])
  })
})

describe('복구본 지우기', () => {
  it('파일에 저장하거나 실행 취소로 파일과 같아지면 지운다', async () => {
    const tab = await openTab('하나|')
    setNumberingSettings(tab.test.editor, custom)
    await settle()
    expect(copies()).toHaveLength(1)
    await saveAs(tab, '논문.yemun')
    expect(copies()).toEqual([])
    tab.test.type('둘')
    await settle()
    expect(keptTexts()).toEqual(['하나둘'])
    tab.test.undo()
    await settle()
    expect(tab.file.getState().isDirty).toBe(false)
    expect(copies()).toEqual([])
  })

  it('저장하는 동안 편집한 것의 복구본은 새 파일과 함께 남긴다', async () => {
    const tab = await openTab()
    tab.test.type('하나')
    await settle()
    files.beforeWrite = async () => {
      expect(keptTexts()).toEqual(['하나'])
      tab.test.type('둘')
      await settle()
    }
    await saveAs(tab, '논문.yemun')
    expect(keptTexts()).toEqual(['하나둘'])
    expect(copies()[0]!.file).toMatchObject({
      ref: { name: '논문.yemun' },
      text: files.contents.get('논문.yemun'),
    })
  })

  it('저장에 실패하거나 저장을 그만두면 그대로 둔다', async () => {
    const tab = await openTab()
    tab.test.type('하나')
    files.choice = null
    await tab.file.save()
    await settle()
    expect(keptTexts()).toEqual(['하나'])
    files.writeError = 'full'
    await saveAs(tab, '논문.yemun')
    expect(keptTexts()).toEqual(['하나'])
  })

  it('변경을 버리고 다른 파일을 열면 지우고, 새 문서를 이전 파일과 짝지어 남기지 않는다', async () => {
    const tab = await openTab()
    setNumberingSettings(tab.test.editor, custom)
    tab.test.type('파일의 글')
    await saveAs(tab, '논문.yemun')
    const other = await openTab()
    other.test.type('쓰던 글')
    await saveAs(other, '쓰던 파일.yemun')
    other.test.type('!')
    await settle()

    prompts.confirmDiscard.mockResolvedValueOnce(false)
    files.choice = '논문.yemun'
    await other.file.open()
    await settle()
    expect(keptTexts()).toEqual(['쓰던 글!'])

    const { writes } = memory
    await other.file.open()
    await settle()
    expect(textOf(other.test)).toEqual(['파일의 글'])
    expect(copies()).toEqual([])
    expect(memory.writes).toBe(writes)
  })
})

describe('복구하기', () => {
  it('갑자기 꺼진 다음에 열면 문서, 설정, 참조가 그대로 돌아온다', async () => {
    const first = await openTab(...LINES)
    setNumberingSettings(first.test.editor, custom)
    first.test.type('더 쓴 글')
    await first.crash()

    const second = await openTab()
    expect(prompts.confirmRestore).toHaveBeenCalledTimes(1)
    expect(prompts.confirmRestore.mock.calls[0]![0].keptAt).toBeInstanceOf(Date)
    expect(second.test.editor.getJSON()).toEqual(first.test.editor.getJSON())
    expect(textOf(second.test)).toEqual(textOf(first.test))
    expect(second.test.lines()[0]).toContain('[(2b)] [(??)]')
    expect(getNumberingSettings(second.test.editor.state)).toEqual(custom)
    expect(second.file.getState()).toEqual({ file: null, isDirty: true, isSaving: false })
    expect(undoDepth(second.test.editor.state)).toBe(0)
    expect(prompts.notify).not.toHaveBeenCalled()
  })

  it('복구하고 저장하면 원래 파일만 갱신하고 묻지 않는다', async () => {
    const first = await openTab()
    first.test.type('하나')
    await saveAs(first, '논문.yemun')
    first.test.type('둘')
    await first.crash()

    const second = await openTab()
    expect(second.file.getState()).toMatchObject({
      file: { ref: { name: '논문.yemun' }, savedAt: first.file.getState().file!.savedAt },
      isDirty: true,
    })
    await second.file.save()
    await settle()
    expect([...files.contents.keys()]).toEqual(['논문.yemun'])
    expect(files.contents.get('논문.yemun')).toContain('하나둘')
    expect(prompts.confirmOverwrite).not.toHaveBeenCalled()
    expect(copies()).toEqual([])

    await second.crash()
    await openTab()
    expect(prompts.confirmRestore).toHaveBeenCalledTimes(1)
  })

  it('그사이 파일이 다른 곳에서 바뀌었으면 덮어쓰기 전에 묻고, 그만두면 복구본이 남는다', async () => {
    const first = await openTab()
    first.test.type('하나')
    await saveAs(first, '논문.yemun')
    first.test.type('둘')
    await first.crash()
    files.contents.set('논문.yemun', '다른 곳에서 바꾼 글')

    const second = await openTab()
    prompts.confirmOverwrite.mockResolvedValueOnce(false)
    await second.file.save()
    await settle()
    expect(prompts.confirmOverwrite.mock.calls).toEqual([['논문.yemun']])
    expect(files.contents.get('논문.yemun')).toBe('다른 곳에서 바꾼 글')
    expect(keptTexts()).toEqual(['하나둘'])
  })

  it('복구하고 저장하지 않은 채 다시 꺼져도 다시 복구할 수 있고, 이어서 쓴 것도 남는다', async () => {
    const first = await openTab()
    first.test.type('하나')
    await first.crash()
    const [kept] = copies()

    const second = await openTab()
    await second.crash()
    expect(copies()).toEqual([kept])

    const third = await openTab()
    expect(textOf(third.test)).toEqual(['하나'])
    third.test.editor.commands.focus('end')
    third.test.type('둘')
    await third.crash()
    expect(keptTexts()).toEqual(['하나둘'])
  })

  it('버리면 빈 문서로 시작하고 다음에는 묻지 않는다', async () => {
    const first = await openTab()
    first.test.type('하나')
    await first.crash()
    prompts.confirmRestore.mockResolvedValueOnce(false)
    const second = await openTab()
    expect(textOf(second.test)).toEqual([''])
    expect(second.file.getState().isDirty).toBe(false)
    expect(copies()).toEqual([])
    await openTab()
    expect(prompts.confirmRestore).toHaveBeenCalledTimes(1)
  })

  it('고르기 전에 꺼져도 복구본이 남는다', async () => {
    const first = await openTab()
    first.test.type('하나')
    await first.crash()
    prompts.confirmRestore.mockReturnValueOnce(new Promise(() => {}))
    const { store, crash } = memory.openTab()
    const test = new TestEditor()
    opened.push(test)
    void startRecovery(test.editor, createDocumentFile(test.editor, files, prompts), store, prompts)
    await settle()
    expect(prompts.confirmRestore).toHaveBeenCalledTimes(1)
    crash()
    expect(textOf((await openTab()).test)).toEqual(['하나'])
  })

  it('읽을 수 없는 복구본은 알리고 지우지 않으며, 다음 복구본을 이어서 묻는다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const first = await openTab()
    first.test.type('하나')
    await first.crash()
    memory.copies.set('망가진 것', { text: '{', file: null, keptAt: new Date(2100, 0, 1) })
    const second = await openTab()
    expect(prompts.notify.mock.calls.map(([message]) => message)).toEqual([
      expect.stringContaining('복구하지 못했습니다'),
    ])
    expect(textOf(second.test)).toEqual(['하나'])
    expect(memory.copies.has('망가진 것')).toBe(true)
  })
})

describe('여러 탭', () => {
  it('쓰고 있는 탭의 문서는 묻지 않고, 서로의 복구본을 건드리지 않는다', async () => {
    const first = await openTab()
    first.test.type('첫째')
    await settle()
    const second = await openTab()
    expect(prompts.confirmRestore).not.toHaveBeenCalled()
    second.test.type('둘째')
    await settle()
    expect(keptTexts()).toEqual(['첫째', '둘째'])
    await saveAs(second, '둘째.yemun')
    expect(keptTexts()).toEqual(['첫째'])
  })

  it('둘 다 꺼지면 하나를 복구한 다음 나머지를 알리고, 새 탭에서 복구할 수 있다', async () => {
    const first = await openTab()
    const second = await openTab()
    first.test.type('첫째')
    await settle()
    second.test.type('둘째')
    await first.crash()
    await second.crash()

    const restored = [await openTab()]
    expect(prompts.notify.mock.calls).toEqual([[expect.stringContaining('1개 더')]])
    restored.push(await openTab())
    expect(prompts.notify).toHaveBeenCalledTimes(1)
    expect(restored.flatMap(({ test }) => textOf(test)).sort()).toEqual(['둘째', '첫째'])
    expect(copies()).toHaveLength(2)
  })

  it('하나를 버리면 나머지를 이어서 묻는다', async () => {
    const tabs = [await openTab(), await openTab()]
    for (const { test } of tabs) test.type('글')
    for (const tab of tabs) await tab.crash()
    prompts.confirmRestore.mockResolvedValueOnce(false)
    const { test } = await openTab()
    expect(prompts.confirmRestore).toHaveBeenCalledTimes(2)
    expect(textOf(test)).toEqual(['글'])
    expect(copies()).toHaveLength(1)
    expect(prompts.notify).not.toHaveBeenCalled()
  })
})

describe('저장소를 쓸 수 없을 때', () => {
  it('편집과 파일 저장은 그대로 되고 오류를 한 번만 적는다', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    memory.error = new Error('저장소를 쓸 수 없습니다.')
    const tab = await openTab()
    log.mockClear()
    tab.test.type('하나')
    await settle()
    tab.test.type('둘')
    await settle()
    expect(log).toHaveBeenCalledTimes(1)
    await saveAs(tab, '논문.yemun')
    expect(tab.file.getState().isDirty).toBe(false)
    expect(files.contents.get('논문.yemun')).toContain('하나둘')
    expect(prompts.notify).not.toHaveBeenCalled()
  })

  it('남기다가 실패하면 더 편집하지 않아도 잠시 뒤에 다시 남긴다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const tab = await openTab()
    vi.useFakeTimers()
    try {
      memory.error = new Error('공간이 부족합니다.')
      tab.test.type('하나')
      await vi.advanceTimersByTimeAsync(0)
      memory.error = null
      expect(copies()).toEqual([])
      await vi.advanceTimersByTimeAsync(10_000)
      expect(keptTexts()).toEqual(['하나'])
    } finally {
      vi.useRealTimers()
    }
  })
})
