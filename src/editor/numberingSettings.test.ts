import { redoDepth, undoDepth } from '@tiptap/pm/history'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_NUMBERING_SETTINGS, type NumberingSettings } from '../numbering/numbering'
import { DEFAULT_DOCUMENT_SETTINGS } from '../storage/documentSettings'
import { createEditor } from './createEditor'
import {
  getBrokenReferences,
  getNumberingSettings,
  onNumberingSettingsChange,
  setNumberingSettings,
} from './exampleNumbering'
import { TestEditor } from './testEditor'

let test: TestEditor

function open(...lines: string[]) {
  test = new TestEditor(...lines)
}

function change(settings: Partial<NumberingSettings>) {
  setNumberingSettings(test.editor, { ...getNumberingSettings(test.editor.state), ...settings })
}

afterEach(() => test.destroy())

describe('표기 설정', () => {
  it('바꾸면 번호, 기호, 참조가 바로 바뀌고 문서와 커서는 그대로다', () => {
    open('본|문 [(1)] [(1나)]', '(1) 예문 [(1가)]', '가. 하나', '나. 둘')
    const { doc } = test.editor.state

    change({ labelScheme: 'consonant' })
    expect(test.lines()).toEqual(['본|문 [(1)] [(1ㄴ)]', '(1) 예문 [(1ㄱ)]', 'ㄱ. 하나', 'ㄴ. 둘'])

    change({
      exampleFormat: '[{n}]',
      subExampleFormat: '{s})',
      exampleReferenceFormat: '예문 {n}',
      subExampleReferenceFormat: '({n}){s}',
    })
    expect(test.lines()).toEqual([
      '본|문 [예문 1] [(1)ㄴ]',
      '[1] 예문 [(1)ㄱ]',
      'ㄱ) 하나',
      'ㄴ) 둘',
    ])
    expect(test.editor.state.doc).toBe(doc)
  })

  it('실행 취소와 다시 실행은 편집만 되돌리고 표기는 새 설정을 따른다', () => {
    open('[(1가)]|', '(1) ', '가. 하나')
    test.type('글')
    const depth = undoDepth(test.editor.state)
    change({ labelScheme: 'roman' })
    expect(undoDepth(test.editor.state)).toBe(depth)

    test.undo()
    expect(test.lines()).toEqual(['[(1a)]|', '(1) ', 'a. 하나'])
    change({ subExampleReferenceFormat: '({n}-{s})' })
    expect(redoDepth(test.editor.state)).toBe(1)
    test.redo()
    expect(test.lines()).toEqual(['[(1-a)]글|', '(1) ', 'a. 하나'])
  })

  it('바꾼 다음에 편집해도 새 설정으로 번호를 매긴다', () => {
    open('(1) 하나|')
    change({ exampleFormat: '{n}.' })
    test.press('Enter', { ctrlKey: true })
    expect(test.lines()).toEqual(['1. 하나', '2. |'])
  })

  it('오류 참조는 그대로 (??)이고 개수도 같다', () => {
    open('[(9)] [(1)]|', '(1) 하나')
    const broken = getBrokenReferences(test.editor.state)
    change({ exampleReferenceFormat: '[{n}]' })
    expect(test.lines()[0]).toBe('[(??)] [[1]]|')
    expect(getBrokenReferences(test.editor.state)).toEqual(broken)
  })

  it('실제로 바뀌었을 때만 알리고, 그만두면 더 알리지 않는다', () => {
    open('문단|')
    const listener = vi.fn()
    const stop = onNumberingSettingsChange(test.editor, listener)
    change({})
    test.type('글')
    expect(listener).not.toHaveBeenCalled()

    change({ labelScheme: 'roman' })
    expect(listener.mock.calls).toEqual([[{ ...DEFAULT_NUMBERING_SETTINGS, labelScheme: 'roman' }]])
    stop()
    change({ labelScheme: 'syllable' })
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('주어진 설정으로 시작한다', () => {
    open()
    const numbering: NumberingSettings = { ...DEFAULT_NUMBERING_SETTINGS, exampleFormat: '<{n}>' }
    const editor = createEditor(document.createElement('div'), {
      ...DEFAULT_DOCUMENT_SETTINGS,
      numbering,
    })
    expect(getNumberingSettings(editor.state)).toEqual(numbering)
    editor.commands.insertContent({ type: 'example', content: [{ type: 'exampleText' }] })
    expect(editor.view.dom.querySelector('.example-marker')?.textContent).toBe('<1>')
    editor.destroy()
  })
})
