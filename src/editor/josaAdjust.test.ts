import { redoDepth, undoDepth } from '@tiptap/pm/history'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_NUMBERING_SETTINGS, type NumberingSettings } from '../numbering/numbering'
import { getNumberingSettings, setNumberingSettings } from './exampleNumbering'
import { TestEditor } from './testEditor'

let test: TestEditor

function open(...lines: string[]) {
  test?.destroy()
  test = new TestEditor(...lines)
}

afterEach(() => test.destroy())

function change(settings: Partial<NumberingSettings>) {
  setNumberingSettings(test.editor, { ...getNumberingSettings(test.editor.state), ...settings })
}

const NEW_EXAMPLE = { ctrlKey: true }
const MOVE = { altKey: true, shiftKey: true }

/** 커서를 표시하지 않고 첫 줄만 읽는다. */
const firstLine = () => test.lines()[0]?.replaceAll('|', '')

describe('번호가 바뀔 때', () => {
  it('예문을 넣으면 조사가 맞춰지고, 실행 취소 한 번에 번호와 조사가 함께 돌아온다', () => {
    open('본문 [(2)]는 글', '(1) 하나|', '(2) 둘')
    test.press('Enter', NEW_EXAMPLE)
    expect(test.lines()).toEqual(['본문 [(3)]은 글', '(1) 하나', '(2) |', '(3) 둘'])

    test.undo()
    expect(test.lines()).toEqual(['본문 [(2)]는 글', '(1) 하나|', '(2) 둘'])
    test.redo()
    expect(firstLine()).toBe('본문 [(3)]은 글')
  })

  it("'이'로 시작하는 서술격 조사도 양쪽으로 맞추고, 주격 조사는 뒤에 붙은 글이 없을 때만 맞춘다", () => {
    open('[(2)]면 [(2)]였다 [(2)]지만 [(2)]가 [(2)]가장', '(1) 하나|', '(2) 둘')
    test.press('Enter', NEW_EXAMPLE)
    expect(firstLine()).toBe('[(3)]이면 [(3)]이었다 [(3)]이지만 [(3)]이 [(3)]가장')
    test.press('Backspace')
    expect(firstLine()).toBe('[(2)]면 [(2)]였다 [(2)]지만 [(2)]가 [(2)]가장')
  })

  it('예문을 옮기면 조사가 맞춰진다', () => {
    open('[(3)]으로 [(1)]이다 [(2)]를', '(1) 하나', '(2) 둘', '(3) 셋|')
    test.press('ArrowUp', MOVE)
    test.press('ArrowUp', MOVE)
    expect(firstLine()).toBe('[(1)]로 [(2)]다 [(3)]을')
    test.undo()
    test.undo()
    expect(firstLine()).toBe('[(3)]으로 [(1)]이다 [(2)]를')
  })

  it('예문을 지우면 조사가 맞춰진다', () => {
    open('[(3)]과 [(2)]가', '(1) 하나', '(2) 둘', '(3) 셋')
    test.click('(1)')
    test.press('Delete')
    expect(firstLine()).toBe('[(2)]와 [(1)]이')
  })

  it('하위 예문을 옮겨 기호가 바뀌면 조사가 맞춰진다', () => {
    open('[(1가)]는', '(1) ', '가. 하나|', '나. 둘')
    change({ labelScheme: 'consonant' })
    test.press('ArrowDown', { altKey: true })
    expect(firstLine()).toBe('[(1ㄴ)]은')
  })

  it('예문이나 하위 예문 안의 참조도 맞춘다', () => {
    open('(1) 하나 [(2)]는', '가. [(2)]가 [(2)]를|', '(2) 둘')
    test.press('Enter', NEW_EXAMPLE)
    expect(test.lines()).toEqual(['(1) 하나 [(3)]은', '가. [(3)]이 [(3)]을', '(2) |', '(3) 둘'])
  })

  it('띄어 쓴 글, 오류 참조 뒤의 글, 조사가 아닌 글은 바꾸지 않는다', () => {
    open('[(2)] 는 [(9)]는 [(2)]에서 [(2)]의', '(1) 하나|', '(2) 둘')
    test.press('Enter', NEW_EXAMPLE)
    expect(firstLine()).toBe('[(3)] 는 [(??)]는 [(3)]에서 [(3)]의')
  })

  it('지워서 오류 참조가 된 참조 뒤의 조사는 그대로 둔다', () => {
    open('[(3)]은 [(2)]는', '(1) 하나', '(2) 둘', '(3) 셋')
    test.click('(3)')
    test.press('Delete')
    test.answer('지우기')
    expect(firstLine()).toBe('[(??)]은 [(2)]는')
  })

  it('붙은 글이 우연히 조사와 같으면 고쳐진다', () => {
    open('[(2)]다음', '(1) 하나|', '(2) 둘')
    test.press('Enter', NEW_EXAMPLE)
    expect(firstLine()).toBe('[(3)]이다음')
  })

  it('고친 조사의 글자 모양이 그대로 남는다', () => {
    open('[(2)]로 [(2)]는', '(1) 하나|', '(2) 둘')
    const { state } = test.editor
    const { bold, underline } = state.schema.marks
    test.editor.view.dispatch(
      state.tr.addMark(2, 3, bold!.create()).addMark(5, 6, underline!.create()),
    )
    test.press('Enter', NEW_EXAMPLE)
    expect(firstLine()).toBe('[(3)]으로 [(3)]은')
    const texts: string[] = []
    test.editor.state.doc.firstChild!.forEach((node) => {
      if (node.isText) texts.push(`${node.text}:${node.marks.map((mark) => mark.type.name).join()}`)
    })
    expect(texts).toEqual(['으로:bold', ' :', '은:underline'])
  })
})

describe('쓰는 중에는 고치지 않는다', () => {
  it('조사를 쓰는 동안에는 바꾸지 않고, 띄어 쓰면 고친다', () => {
    open('[(2)]|', '(1) 하나', '(2) 둘')
    test.type('이')
    expect(test.lines()[0]).toBe('[(2)]이|')
    test.type('다')
    expect(test.lines()[0]).toBe('[(2)]이다|')
    test.type(' ')
    expect(test.lines()[0]).toBe('[(2)]다 |')
  })

  it('커서가 떠나면 고치고, 실행 취소하면 쓴 글과 함께 돌아간다', () => {
    open('[(3)]|', '(1) 하나', '(2) 둘', '(3) 셋')
    test.type('는')
    expect(test.lines()[0]).toBe('[(3)]는|')
    test.putCursor('하나')
    expect(firstLine()).toBe('[(3)]은')
    test.undo()
    expect(firstLine()).toBe('[(3)]')
  })

  it('참조 바로 뒤에 커서를 두고 있어도 쓰는 중으로 본다', () => {
    open('[(3)]|는', '(1) 하나', '(2) 둘', '(3) 셋')
    expect(test.lines()[0]).toBe('[(3)]|는')
    test.putCursor('하나')
    expect(firstLine()).toBe('[(3)]은')
  })

  it('쓰는 중이어도 번호가 바뀐 참조의 조사는 고친다', () => {
    open('(1) 하나', '(2) 둘 [(2)]는|')
    test.press('ArrowUp', MOVE)
    expect(test.lines()[0]).toBe('(1) 둘 [(1)]은|')
  })

  it('한글을 조합하는 동안에는 고치지 않고, 조합이 끝난 다음에 고친다', async () => {
    open('[(3)]|', '(1) 하나', '(2) 둘', '(3) 셋')
    test.type('는')
    const { view } = test.editor
    view.dom.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
    expect(view.composing).toBe(true)
    test.putCursor('하나')
    expect(firstLine()).toBe('[(3)]는')

    view.dom.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
    await new Promise((resolve) => setTimeout(resolve))
    expect(firstLine()).toBe('[(3)]은')
    test.undo()
    expect(firstLine()).toBe('[(3)]')
  })
})

describe('표기 설정을 바꿀 때', () => {
  it('바뀐 참조의 읽기에 맞추고, 실행 취소 기록에 남기지 않는다', () => {
    open('[(1가)]는 [(1)]은 [(1나)]를|', '(1) ', '가. 하나', '나. 둘')
    const depth = undoDepth(test.editor.state)
    change({ labelScheme: 'consonant' })
    expect(test.lines()[0]).toBe('[(1ㄱ)]은 [(1)]은 [(1ㄴ)]을|')
    change({ labelScheme: 'roman' })
    expect(test.lines()[0]).toBe('[(1a)]는 [(1)]은 [(1b)]를|')
    change({ exampleReferenceFormat: '({n}번)', subExampleReferenceFormat: '({n}-{s})' })
    expect(test.lines()[0]).toBe('[(1-a)]는 [(1번)]은 [(1-b)]를|')
    change({ exampleReferenceFormat: '<{n}호>' })
    expect(test.lines()[0]).toBe('[(1-a)]는 [<1호>]는 [(1-b)]를|')
    expect(undoDepth(test.editor.state)).toBe(depth)
    expect(redoDepth(test.editor.state)).toBe(0)
  })

  it('읽을 수 없는 글자로 끝나는 형식이면 고치지 않는다', () => {
    open('[(1)]은|', '(1) 하나')
    change({ exampleReferenceFormat: '({n}α)' })
    expect(test.lines()[0]).toBe('[(1α)]은|')
  })

  it('실행 취소와 다시 실행 뒤에도 조사는 지금의 설정에 맞는다', () => {
    open('본문 [(2)]는', '(1) 하나|', '(2) 둘')
    test.press('Enter', NEW_EXAMPLE)
    expect(firstLine()).toBe('본문 [(3)]은')
    change({ exampleReferenceFormat: '({n}호)' })
    expect(firstLine()).toBe('본문 [(3호)]는')

    test.undo()
    expect(test.lines()).toEqual(['본문 [(2호)]는', '(1) 하나|', '(2) 둘'])
    test.redo()
    expect(firstLine()).toBe('본문 [(3호)]는')
  })

  it('설정을 바꾼 뒤 조사가 고쳐지지 않았던 편집을 실행 취소해도 설정에 맞는다', () => {
    open('본문 [(2)]로', '(1) 하나|', '(2) 둘')
    change({ exampleReferenceFormat: '({n}호)' })
    test.press('Enter', NEW_EXAMPLE)
    expect(firstLine()).toBe('본문 [(3호)]로')
    change({ exampleReferenceFormat: DEFAULT_NUMBERING_SETTINGS.exampleReferenceFormat })
    expect(firstLine()).toBe('본문 [(3)]으로')

    test.undo()
    expect(test.lines()).toEqual(['본문 [(2)]로', '(1) 하나|', '(2) 둘'])
    test.redo()
    expect(firstLine()).toBe('본문 [(3)]으로')
    test.undo()
    expect(firstLine()).toBe('본문 [(2)]로')
  })
})

describe('복사', () => {
  it('고친 조사가 복사한 글에 나온다', () => {
    open('본문 [(2)]는 글', '(1) 하나|', '(2) 둘')
    test.press('Enter', NEW_EXAMPLE)
    const end = test.editor.state.doc.firstChild!.nodeSize - 1
    test.editor.commands.setTextSelection({ from: 1, to: end })
    expect(test.copy().getData('text/plain')).toBe('본문 (3)은 글')
  })
})
