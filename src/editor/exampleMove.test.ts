import { undoDepth } from '@tiptap/pm/history'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TestEditor } from './testEditor'

const ALT = { altKey: true }
const ALT_SHIFT = { altKey: true, shiftKey: true }

let test: TestEditor

function open(...lines: string[]) {
  test = new TestEditor(...lines)
}

/** 예문과 하위 예문의 내용을 id로 찾는다. 하위 예문이 떠나거나 들어온 예문은 본문만 비교한다. */
function contentById(): Map<string, unknown> {
  const contents = new Map<string, unknown>()
  test.editor.state.doc.descendants((node) => {
    if (node.type.name === 'subExample') contents.set(node.attrs.id, node.toJSON().content)
    if (node.type.name === 'example') {
      const text = node.firstChild?.type.name === 'exampleText' ? node.firstChild : null
      contents.set(node.attrs.id, text?.toJSON().content)
    }
  })
  return contents
}

/** 옮긴 결과, id와 내용의 보존, 실행 취소 한 번과 다시 실행을 함께 확인한다. */
function expectMove(action: () => void, ...after: string[]) {
  const before = test.lines()
  const idsBefore = test.ids()
  const contents = contentById()
  const depth = undoDepth(test.editor.state)

  action()
  expect(test.lines()).toEqual(after)
  expect(contentById()).toEqual(contents)
  expect(() => test.editor.state.doc.check()).not.toThrow()
  expect(undoDepth(test.editor.state)).toBe(depth + 1)
  const idsAfter = test.ids()

  test.undo()
  expect(test.lines()).toEqual(before)
  expect(test.ids()).toEqual(idsBefore)

  test.redo()
  expect(test.lines().map(withoutCursor)).toEqual(after.map(withoutCursor))
  expect(test.ids()).toEqual(idsAfter)
}

function withoutCursor(line: string) {
  return line.replaceAll('|', '')
}

/** 문서도 실행 취소 기록도 바뀌지 않는지 확인한다. */
function expectNoChange(action: () => void) {
  const { doc } = test.editor.state
  const lines = test.lines()
  const depth = undoDepth(test.editor.state)
  action()
  expect(test.editor.state.doc.eq(doc)).toBe(true)
  expect(test.lines()).toEqual(lines)
  expect(undoDepth(test.editor.state)).toBe(depth)
}

afterEach(() => {
  test.destroy()
  vi.restoreAllMocks()
})

describe('하위 예문 옮기기 (Alt+↑, Alt+↓)', () => {
  it('위로 한 칸 옮기고 기호를 다시 매긴다', () => {
    open('(1) 본문', '가. 하나', '나. 둘|째', '다. 셋')
    expectMove(() => test.press('ArrowUp', ALT), '(1) 본문', '가. 둘|째', '나. 하나', '다. 셋')
  })

  it('아래로 한 칸 옮긴다', () => {
    open('(1) 가. |하나', '나. 둘', '다. 셋')
    expectMove(() => test.press('ArrowDown', ALT), '(1) 가. 둘', '나. |하나', '다. 셋')
  })

  it('맨 앞에서 위로 누르면 앞 예문의 마지막 하위 예문이 된다', () => {
    open('(1) 본문', '가. 하나', '(2) 가. 둘|', '나. 셋')
    expectMove(() => test.press('ArrowUp', ALT), '(1) 본문', '가. 하나', '나. 둘|', '(2) 가. 셋')
  })

  it('맨 끝에서 아래로 누르면 다음 예문의 첫 하위 예문이 된다', () => {
    open('(1) 가. 하나', '나. 둘|', '(2) 가. 셋')
    expectMove(() => test.press('ArrowDown', ALT), '(1) 가. 하나', '(2) 가. 둘|', '나. 셋')
  })

  it('본문이 있는 예문의 첫 하위 예문은 본문을 넘지 않고 앞 예문으로 간다', () => {
    open('(1) 가. 하나', '(2) 본문', '가. 둘|', '나. 셋')
    expectMove(() => test.press('ArrowUp', ALT), '(1) 가. 하나', '나. 둘|', '(2) 본문', '가. 셋')
  })

  it('다음 예문에 본문이 있으면 본문 아래의 첫 자리에 들어간다', () => {
    open('(1) 가. 하나', '나. 둘|', '(2) 본문', '가. 셋')
    expectMove(
      () => test.press('ArrowDown', ALT),
      '(1) 가. 하나',
      '(2) 본문',
      '가. 둘|',
      '나. 셋',
    )
  })

  it.each([
    ['ArrowUp', ['(1) 본문', '(2) 가. 하|나', '나. 둘'], ['(1) 본문', '가. 하|나', '(2) 가. 둘']],
    ['ArrowDown', ['(1) 가. 하나', '나. 둘|', '(2) 본문'], ['(1) 가. 하나', '(2) 본문', '가. 둘|']],
  ])('본문만 있는 예문으로 옮기면 본문 아래에 들어간다 (%s)', (key, before, after) => {
    open(...before)
    expectMove(() => test.press(key, ALT), ...after)
  })

  it('이웃 예문과의 사이에 있는 일반 문단을 건너뛴다', () => {
    open('(1) 가. 하나', '문단', '', '(2) 가. 둘|', '나. 셋')
    expectMove(
      () => test.press('ArrowUp', ALT),
      '(1) 가. 하나',
      '나. 둘|',
      '문단',
      '',
      '(2) 가. 셋',
    )
  })

  it('하나 남은 하위 예문을 옮기면 원래 예문은 빈 본문으로 남는다', () => {
    open('(1) 가. 하나', '(2) 가. 둘|', '(3) 셋')
    expectMove(() => test.press('ArrowUp', ALT), '(1) 가. 하나', '나. 둘|', '(2) ', '(3) 셋')
  })

  it('하나 남은 하위 예문을 옮겨도 본문이 있으면 본문이 그대로 남는다', () => {
    open('(1) 본문', '가. 하나|', '(2) 가. 둘')
    expectMove(() => test.press('ArrowDown', ALT), '(1) 본문', '(2) 가. 하나|', '나. 둘')
  })

  it.each([
    ['이웃 예문이 없는 맨 앞', 'ArrowUp', ['문단', '(1) 가. 하|나', '나. 둘']],
    ['이웃 예문이 없는 맨 끝', 'ArrowDown', ['(1) 가. 하나', '나. 둘|', '문단']],
    ['예문 본문에서 위로', 'ArrowUp', ['(1) 가. 하나', '(2) 본|문', '가. 둘']],
    ['예문 본문에서 아래로', 'ArrowDown', ['(1) 본|문', '가. 하나', '나. 둘']],
    ['여러 하위 예문을 선택', 'ArrowDown', ['(1) 가. 하|나', '나. 둘|', '다. 셋']],
  ])('%s: 키만 받고 문서를 바꾸지 않는다', (_name, key, lines) => {
    open(...lines)
    expectNoChange(() => expect(test.press(key, ALT)).toBe(true))
  })

  it('선택한 글, 서식, 줄바꿈이 따라간다', () => {
    open('(1) 가. 하나', '나. 철|수가/밥|을')
    test.editor.commands.toggleBold()
    test.editor.commands.toggleUnderline()
    expectMove(() => test.press('ArrowUp', ALT), '(1) 가. 철|수가/밥|을', '나. 하나')
    expect(test.editor.getHTML()).toContain('철<strong><u>수가<br>밥</u></strong>을')
  })

  it('거꾸로 선택한 글은 방향까지 그대로다', () => {
    open('(1) 가. 하나', '나. 둘째|')
    const end = test.editor.state.selection.from
    const { tr } = test.editor.state
    test.editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, end, end - 2)))
    test.press('ArrowUp', ALT)
    expect(test.lines()).toEqual(['(1) 가. |둘째|', '나. 하나'])
    expect(test.editor.state.selection.anchor).toBeGreaterThan(test.editor.state.selection.head)
  })

  it('거듭 눌러 끝까지 옮기고, 한 번에 하나씩 되돌린다', () => {
    open('(1) 가. 하|나', '나. 둘', '문단', '(2) 본문', '가. 셋')
    const steps = [test.lines()]
    for (let i = 0; i < 4; i++) {
      test.press('ArrowDown', ALT)
      steps.push(test.lines())
    }
    expect(steps.slice(1)).toEqual([
      ['(1) 가. 둘', '나. 하|나', '문단', '(2) 본문', '가. 셋'],
      ['(1) 가. 둘', '문단', '(2) 본문', '가. 하|나', '나. 셋'],
      ['(1) 가. 둘', '문단', '(2) 본문', '가. 셋', '나. 하|나'],
      ['(1) 가. 둘', '문단', '(2) 본문', '가. 셋', '나. 하|나'],
    ])
    for (const expected of [steps[2], steps[1], steps[0]]) {
      test.undo()
      expect(test.lines()).toEqual(expected)
    }
  })
})

describe('예문 옮기기 (Alt+Shift+↑, Alt+Shift+↓)', () => {
  it('예문을 통째로 위로 옮기고 번호를 다시 매긴다', () => {
    open('(1) 하나', '(2) 본문', '가. 둘', '나. 셋|', '(3) 넷')
    expectMove(
      () => test.press('ArrowUp', ALT_SHIFT),
      '(1) 본문',
      '가. 둘',
      '나. 셋|',
      '(2) 하나',
      '(3) 넷',
    )
  })

  it('예문을 아래로 옮긴다', () => {
    open('(1) 하|나', '(2) 본문', '가. 둘')
    expectMove(() => test.press('ArrowDown', ALT_SHIFT), '(1) 본문', '가. 둘', '(2) 하|나')
  })

  it('한 칸은 블록 하나라서 일반 문단도 하나씩 넘는다', () => {
    open('(1) 하나', '문단', '(2) 둘|')
    expectMove(() => test.press('ArrowUp', ALT_SHIFT), '(1) 하나', '(2) 둘|', '문단')
  })

  it('여러 하위 예문에 걸친 선택도 예문과 함께 간다', () => {
    open('(1) 가. 하|나', '나. 둘|', '문단')
    expectMove(() => test.press('ArrowDown', ALT_SHIFT), '문단', '(1) 가. 하|나', '나. 둘|')
  })

  it.each([
    ['문서의 처음', 'ArrowUp', ['(1) 하|나', '문단']],
    ['문서의 끝', 'ArrowDown', ['문단', '(1) 하|나']],
    ['두 예문에 걸쳐 선택', 'ArrowDown', ['(1) 하|나', '(2) 둘|', '문단']],
  ])('%s: 키만 받고 문서를 바꾸지 않는다', (_name, key, lines) => {
    open(...lines)
    expectNoChange(() => expect(test.press(key, ALT_SHIFT)).toBe(true))
  })
})

describe('옮기기 키의 공통 동작', () => {
  it.each([ALT, ALT_SHIFT])('예문 밖에서는 문서를 바꾸지 않는다 (%o)', (options) => {
    open('(1) 하나', '문|단', '(2) 가. 둘')
    expectNoChange(() => {
      test.press('ArrowUp', options)
      test.press('ArrowDown', options)
    })
  })

  it.each([ALT, ALT_SHIFT])('예문을 통째로 선택했을 때는 문서를 바꾸지 않는다 (%o)', (options) => {
    open('(1) 가. 하나|', '(2) 가. 둘')
    const { tr } = test.editor.state
    test.editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, 0)))
    const { doc } = test.editor.state
    test.press('ArrowDown', options)
    expect(test.editor.state.doc.eq(doc)).toBe(true)
  })

  it('바로 전의 입력과 따로 되돌아간다', () => {
    open('(1) 가. 하나', '나. |')
    test.type('둘')
    test.press('ArrowUp', ALT)
    expect(test.lines()).toEqual(['(1) 가. 둘|', '나. 하나'])
    test.undo()
    expect(test.lines()).toEqual(['(1) 가. 하나', '나. 둘|'])
  })

  it('옮긴 뒤 커서가 보이게 화면을 넘긴다', () => {
    open('(1) 가. 하나|', '나. 둘')
    const scrolled = vi.fn()
    test.editor.on('transaction', ({ transaction }) => scrolled(transaction.scrolledIntoView))
    test.press('ArrowDown', ALT)
    test.press('ArrowUp', ALT_SHIFT)
    expect(scrolled.mock.calls).toEqual([[true]])
  })

  it.each([
    ['Process', 229, ALT],
    ['ArrowUp', 229, ALT],
    ['ArrowUp', 38, ALT],
    ['ArrowUp', 38, ALT_SHIFT],
  ])('한글 조합 중에는 넘기고, 끝난 뒤 글자를 지키며 옮긴다 (%s, %i, %o)', (key, keyCode, options) => {
    open('(1) 가. 하나', '(2) 가. |')
    const ids = test.ids()
    const composition = test.compose('밥')
    test.press(key, { keyCode, isComposing: true, ...options })
    expect(test.ids()).toEqual(ids)

    composition.end()
    test.press('ArrowUp', options)
    expect(test.lines()).toEqual(
      options === ALT ? ['(1) 가. 하나', '나. 밥|', '(2) '] : ['(1) 가. 밥|', '(2) 가. 하나'],
    )
    expect([...test.ids()].sort()).toEqual([...ids].sort())
  })
})
