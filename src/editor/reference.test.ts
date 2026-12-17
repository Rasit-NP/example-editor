import { NodeSelection } from '@tiptap/pm/state'
import { afterEach, describe, expect, it } from 'vitest'
import { expectMove } from './moveAssertions'
import { TestEditor } from './testEditor'

const CTRL = { ctrlKey: true }
const ALT = { altKey: true }
const ALT_SHIFT = { altKey: true, shiftKey: true }

let test: TestEditor

function open(...lines: string[]) {
  test = new TestEditor(...lines)
}

/** 문서에 나오는 순서대로 늘어놓은 참조의 대상 id */
function targetIds(): string[] {
  const ids: string[] = []
  test.editor.state.doc.descendants((node) => {
    if (node.type.name === 'reference') ids.push(...node.attrs.targetIds)
  })
  return ids
}

function referenceElement(): HTMLElement {
  return test.dom.querySelector<HTMLElement>('.reference')!
}

/** 첫 번째 참조를 누른 것처럼 통째로 선택한다. */
function selectReference() {
  const { state, view } = test.editor
  let pos = -1
  state.doc.descendants((node, nodePos) => {
    if (pos < 0 && node.type.name === 'reference') pos = nodePos
  })
  view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, pos)))
}

afterEach(() => test.destroy())

describe('참조 표시', () => {
  it('본문, 예문, 하위 예문에서 앞뒤의 대상을 현재 번호로 보여 준다', () => {
    const lines = ['|[(2)]와 [(2가)]', '(1) [(2나)]', '가. [(1)]/[(1가)]', '(2) 둘', '가. 하나', '나. 둘']
    open(...lines)
    expect(test.lines()).toEqual(lines)
  })

  it('번호는 저장하지 않고 대상의 id만 저장한다', () => {
    open('|[(1)]', '(1) 하나')
    const reference = test.editor.state.doc.firstChild?.firstChild
    expect(reference?.attrs).toEqual({ targetIds: [test.ids()[0]] })
    expect(test.editor.state.doc.textContent).toBe('하나')
    expect(test.editor.getHTML()).not.toContain('(1)')
  })

  it('HTML로 바꿨다가 읽어도 같은 대상을 가리킨다', () => {
    open('|[(1)]', '(1) 하나')
    const ids = targetIds()
    test.editor.commands.setContent(test.editor.getHTML())
    expect(targetIds()).toEqual(ids)
    expect(referenceElement().textContent).toBe('(1)')
  })

  it('대상이 없으면 오류 참조로 구분한다', () => {
    open('|[(1)][(9)]', '(1) 하나')
    const classNames = [...test.dom.querySelectorAll('.reference')].map(({ className }) => className)
    expect(test.lines()[0]).toBe('|[(1)][(??)]')
    expect(classNames).toEqual(['reference', 'reference broken'])
  })
})

describe('참조의 자동 갱신', () => {
  it('(3)을 맨 앞으로 옮기면 참조가 (1)로 바뀐다', () => {
    open('[(3)]', '(1) 하나', '(2) 둘', '(3) 셋|')
    const [id] = targetIds()
    test.press('ArrowUp', ALT_SHIFT)
    test.press('ArrowUp', ALT_SHIFT)
    expect(test.lines()).toEqual(['[(1)]', '(1) 셋|', '(2) 하나', '(3) 둘'])
    expect(targetIds()).toEqual([id])
  })

  it('(1)과 (2) 사이에 새 예문을 넣으면 (2)를 가리키던 참조가 (3)으로 바뀐다', () => {
    open('(1) 하나|', '(2) 둘', '[(2)]')
    test.press('Enter', CTRL)
    expect(test.lines()).toEqual(['(1) 하나', '(2) |', '(3) 둘', '[(3)]'])
    test.undo()
    expect(test.lines().at(-1)).toBe('[(2)]')
    test.redo()
    expect(test.lines().at(-1)).toBe('[(3)]')
  })

  it('(1나)를 (2)의 첫 하위 예문으로 옮기면 참조가 (2가)로 바뀐다', () => {
    open('[(1나)] [(2가)]', '(1) ', '가. 하나', '나. 둘|', '(2) ', '가. 셋')
    expectMove(
      test,
      () => test.press('ArrowDown', ALT),
      ...['[(2가)] [(2나)]', '(1) ', '가. 하나', '(2) ', '가. 둘|', '나. 셋'],
    )
  })

  it('대상을 지우면 (??)가 되고, 실행 취소하면 돌아온다', () => {
    open('[(1가)] [(1나)]', '(1) ', '가. |', '나. 둘')
    test.press('Backspace')
    test.answer('지우기')
    expect(test.lines()[0]).toBe('[(??)] [(1가)]')
    test.undo()
    expect(test.lines()[0]).toBe('[(1가)] [(1나)]')
    test.redo()
    expect(test.lines()[0]).toBe('[(??)] [(1가)]')
  })
})

describe('참조가 들어 있는 글의 편집', () => {
  it.each([
    ['Backspace', '앞[(1)]|뒤'],
    ['Delete', '앞|[(1)]뒤'],
  ])('%s를 한 번 누르면 통째로 지워진다', (key, line) => {
    open(line, '(1) 하나')
    test.press(key)
    expect(test.lines()[0]).toBe('앞|뒤')
    test.undo()
    expect(test.lines()[0]?.replace('|', '')).toBe('앞[(1)]뒤')
  })

  it('누르거나 화살표로 지나가면 통째로 선택된다', () => {
    open('앞|[(1)]뒤', '(1) 하나')
    test.press('ArrowRight')
    const { selection } = test.editor.state
    expect(selection).toBeInstanceOf(NodeSelection)
    expect(referenceElement().classList).toContain('ProseMirror-selectednode')
    expect(referenceElement().contentEditable).toBe('false')
  })

  it('하위 예문을 나누고 합쳐도 참조가 남는다', () => {
    open('(1) ', '가. 앞[(1)]|[(1가)]뒤')
    const ids = targetIds()
    test.press('Enter')
    expect(test.lines()).toEqual(['(1) ', '가. 앞[(1)]', '나. |[(1가)]뒤'])
    test.press('Backspace')
    expect(test.lines()).toEqual(['(1) ', '가. 앞[(1)]|[(1가)]뒤'])
    expect(targetIds()).toEqual(ids)
  })

  it('참조만 들어 있는 하위 예문을 빈 것으로 보지 않는다', () => {
    const lines = ['(1) ', '가. 하나', '나. [(1)]|']
    open(...lines)
    test.press('Enter')
    expect(test.lines()).toEqual(['(1) ', '가. 하나', '나. [(1)]', '다. |'])
    test.undo()
    test.editor.commands.setTextSelection(test.editor.state.selection.from - 1)
    test.press('Backspace')
    expect(test.lines()).toEqual(['(1) ', '가. 하나|[(1)]'])
  })

  it('참조만 들어 있는 예문의 맨 앞에서 Backspace를 눌러도 문단으로 바뀌지 않는다', () => {
    const lines = ['문단', '(1) |[(1)]']
    open(...lines)
    test.press('Backspace')
    expect(test.lines()).toEqual(lines)
  })

  it('참조만 들어 있는 문단에서 새 예문을 넣으면 그 아래에 들어간다', () => {
    open('[(1)]|', '(1) 하나')
    test.press('Enter', CTRL)
    expect(test.lines()).toEqual(['[(2)]', '(1) |', '(2) 하나'])
  })

  it('참조를 선택한 채 하위 예문을 옮기면 선택이 따라간다', () => {
    open('(1) ', '가. [(1)]', '나. 둘', '다. 셋|')
    selectReference()
    test.press('ArrowDown', ALT)
    test.press('ArrowDown', ALT)
    expect(test.lines()).toEqual(['(1) ', '가. 둘', '나. 셋', '다. |[(1)]|'])
    expect(test.editor.state.selection).toBeInstanceOf(NodeSelection)
  })
})
