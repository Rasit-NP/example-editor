import { closeHistory } from '@tiptap/pm/history'
import { Selection, TextSelection } from '@tiptap/pm/state'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getNumbering } from './exampleNumbering'
import { expectNoChange } from './moveAssertions'
import { TestEditor } from './testEditor'

const CTRL = { ctrlKey: true }
const SHIFT = { shiftKey: true }
const ALT = { altKey: true }

let test: TestEditor

function open(...lines: string[]) {
  test = new TestEditor(...lines)
}

/** 모든 id가 있고 서로 다르며, 문서 구조가 올바른지 확인한다. */
function expectSoundDocument() {
  const ids = test.ids()
  expect(ids.every((id) => typeof id === 'string' && id !== '')).toBe(true)
  expect(new Set(ids).size).toBe(ids.length)
  expect(() => test.editor.state.doc.check()).not.toThrow()
}

/** 동작한 결과와, 한 번의 실행 취소와 다시 실행으로 오간 결과를 함께 확인한다. */
function expectAction(action: () => void, ...after: string[]) {
  const before = test.lines()
  const idsBefore = test.ids()

  action()
  expect(test.lines()).toEqual(after)
  expectSoundDocument()
  const idsAfter = test.ids()

  test.undo()
  expect(test.lines()).toEqual(before)
  expect(test.ids()).toEqual(idsBefore)

  test.redo()
  // 다시 실행한 뒤의 커서 자리는 편집기의 기본 동작에 맡긴다.
  expect(test.lines().map(withoutCursor)).toEqual(after.map(withoutCursor))
  expect(test.ids()).toEqual(idsAfter)
}

function withoutCursor(line: string) {
  return line.replaceAll('|', '')
}

afterEach(() => {
  test.destroy()
  vi.restoreAllMocks()
})

describe('새 예문 (Ctrl+Enter)', () => {
  it('빈 문단을 예문으로 바꾼다', () => {
    open('|')
    expectAction(() => test.press('Enter', CTRL), '(1) |')
  })

  it('글이 있는 문단은 나누지 않고 그 아래에 넣는다', () => {
    open('앞|뒤', '다음 문단')
    expectAction(() => test.press('Enter', CTRL), '앞뒤', '(1) |', '다음 문단')
  })

  it('예문 사이에 넣으면 뒤의 번호를 다시 매긴다', () => {
    open('(1) 하나|', '(2) 둘', '가. 둘째')
    expectAction(() => test.press('Enter', CTRL), '(1) 하나', '(2) |', '(3) 둘', '가. 둘째')
  })

  it('하위 예문에서 누르면 예문 전체의 아래에 넣는다', () => {
    open('(1) ', '가. 하|나', '나. 둘', '문단')
    expectAction(() => test.press('Enter', CTRL), '(1) ', '가. 하나', '나. 둘', '(2) |', '문단')
  })

  it('선택한 글을 지우지 않는다', () => {
    open('앞|가운데|뒤')
    expectAction(() => test.press('Enter', CTRL), '앞가운데뒤', '(1) |')
  })
})

describe('하위 예문 추가 (Alt+Enter)', () => {
  it.each([
    ['예문의 끝', ['(1) 예문입니다.|'], ['(1) 예문입니다.', '가. |']],
    ['예문의 가운데', ['(1) 예문|입니다.'], ['(1) 예문입니다.', '가. |']],
    ['빈 예문', ['(1) |'], ['(1) ', '가. |']],
    [
      '하위 예문이 있는 예문',
      ['(1) 예|문', '가. 하나', '(2) 둘'],
      ['(1) 예문', '가. 하나', '나. |', '(2) 둘'],
    ],
    ['선택한 글이 있는 예문', ['(1) 앞|가운데|뒤'], ['(1) 앞가운데뒤', '가. |']],
    [
      '하위 예문의 가운데',
      ['(1) 예문', '가. 앞|뒤', '나. 둘'],
      ['(1) 예문', '가. 앞뒤', '나. |', '다. 둘'],
    ],
    ['하위 예문의 맨 앞', ['(1) ', '가. |하나'], ['(1) ', '가. 하나', '나. |']],
    ['선택한 글이 있는 하위 예문', ['(1) ', '가. |하나|'], ['(1) ', '가. 하나', '나. |']],
  ])('%s에서는 글을 그대로 두고 빈 하위 예문을 추가한다', (_name, before, after) => {
    open(...before)
    const ids = test.ids()
    expectAction(() => expect(test.press('Enter', ALT)).toBe(true), ...after)
    expect(test.ids()).toHaveLength(ids.length + 1)
    expect(test.ids()).toEqual(expect.arrayContaining(ids))
  })

  it('서식과 줄바꿈을 그대로 둔다', () => {
    open('(1) |철수/가|')
    test.editor.commands.toggleBold()
    test.press('Enter', ALT)
    expect(test.editor.getHTML()).toContain('<strong>철수<br>가</strong>')
  })

  it.each([
    ['본문', ['문|단', '(1) 하나']],
    ['여러 문단을 선택한 본문', ['문|단', '둘|째']],
  ])('%s에서는 키만 받고 문서를 바꾸지 않는다', (_name, lines) => {
    open(...lines)
    // 키를 받지 않으면 Chrome이 문단을 나눈다.
    expectNoChange(test, () => expect(test.press('Enter', ALT)).toBe(true))
  })
})

describe('예문의 글과 첫 하위 예문 바꾸기 (Tab, Shift+Tab)', () => {
  it.each([
    ['글의 가운데', ['(1) 철수가| 먹었다/정말'], ['(1) ', '가. 철수가| 먹었다/정말']],
    ['글의 처음', ['(1) |하나', '(2) 둘'], ['(1) ', '가. |하나', '(2) 둘']],
    ['글의 끝', ['문단', '(1) 하나/|'], ['문단', '(1) ', '가. 하나/|']],
    ['글을 선택한 예문', ['(1) 앞|가운데|뒤'], ['(1) ', '가. 앞|가운데|뒤']],
    ['글을 모두 선택한 예문', ['(1) |하나|'], ['(1) ', '가. |하나|']],
    ['빈 예문', ['(1) |'], ['(1) ', '가. |']],
  ])('%s에서 Tab은 글을 첫 하위 예문으로, Shift+Tab은 다시 예문의 글로 바꾼다', (_name, text, sub) => {
    open(...text)
    const ids = test.ids()
    expectAction(() => expect(test.press('Tab')).toBe(true), ...sub)
    // 하위 예문의 id만 새로 생긴다.
    const added = test.ids().filter((id) => !ids.includes(id))
    expect(added).toHaveLength(1)
    expect(test.ids().filter((id) => id !== added[0])).toEqual(ids)

    test.destroy()
    open(...text)
    const { doc, selection } = test.editor.state
    test.press('Tab')
    test.press('Tab', SHIFT)
    expect(test.lines()).toEqual(text)
    expect(test.editor.state.doc.eq(doc)).toBe(true)
    expect(test.editor.state.selection.toJSON()).toEqual(selection.toJSON())
  })

  it.each([
    ['글의 가운데', ['(1) ', '가. 하|나/둘'], ['(1) 하|나/둘']],
    ['선택한 글', ['(1) ', '가. |하나|', '문단'], ['(1) |하나|', '문단']],
    ['빈 하위 예문', ['(1) ', '가. |'], ['(1) |']],
  ])('%s에서 Shift+Tab을 눌러도 커서와 선택한 자리를 지킨다', (_name, before, after) => {
    open(...before)
    const [exampleId] = test.ids()
    expectAction(() => expect(test.press('Tab', SHIFT)).toBe(true), ...after)
    expect(test.ids()).toEqual([exampleId])
  })

  it('거꾸로 끌어서 선택한 방향도 지킨다', () => {
    open('(1) 하나둘')
    test.editor.view.dispatch(
      test.editor.state.tr.setSelection(TextSelection.create(test.editor.state.doc, 4, 2)),
    )
    test.press('Tab')
    const { anchor, head } = test.editor.state.selection
    expect([anchor, head]).toEqual([6, 4])
  })

  it('서식과 참조를 그대로 두고, 그 예문을 가리키던 참조도 그대로 그 예문을 가리킨다', () => {
    open('[(1)]', '(1) |철수|가 [(2)]/[(1)]', '(2) 둘')
    test.editor.commands.toggleBold()
    test.editor.commands.toggleUnderline()
    const html = '<strong><u>철수</u></strong>가 '
    const content = test.editor.state.doc.child(1).child(0).content

    test.press('Tab')
    expect(test.lines()).toEqual(['[(1)]', '(1) ', '가. |철수|가 [(2)]/[(1)]', '(2) 둘'])
    expect(test.editor.getHTML()).toContain(html)
    expect(test.editor.state.doc.child(1).child(1).content.eq(content)).toBe(true)

    test.press('Tab', SHIFT)
    expect(test.lines()).toEqual(['[(1)]', '(1) |철수|가 [(2)]/[(1)]', '(2) 둘'])
    expect(test.editor.state.doc.child(1).child(0).content.eq(content)).toBe(true)
  })

  it('글을 쓰기 전에 켠 서식을 이어 간다', () => {
    open('(1) |')
    test.editor.commands.toggleBold()
    test.press('Tab')
    test.type('하나')
    expect(test.editor.getHTML()).toContain('<strong>하나</strong>')
  })

  it.each([
    ['하위 예문이 있는 예문의 글', ['(1) 예|문', '가. 하나']],
    ['하위 예문이 있는 예문의 빈 글', ['(1) |', '가. 하나']],
    ['예문의 글이 있는 하위 예문', ['(1) 예문', '가. 하|나']],
    ['둘 이상인 하위 예문의 첫째', ['(1) ', '가. 하|나', '나. 둘']],
    ['둘 이상인 하위 예문의 둘째', ['(1) ', '가. 하나', '나. 둘|']],
    ['여러 하위 예문을 선택한 곳', ['(1) ', '가. 하|나', '나. 둘|']],
    ['예문의 글과 하위 예문을 선택한 곳', ['(1) |', '가. 하나|']],
    ['예문과 문단에 걸쳐 선택한 곳', ['(1) 하|나', '문|단']],
    ['문단과 예문에 걸쳐 선택한 곳', ['문|단', '(1) 하|나']],
  ])('%s에서는 초점만 붙잡고 문서와 커서를 바꾸지 않는다', (_name, lines) => {
    open(...lines)
    for (const options of [{}, SHIFT]) {
      expectNoChange(test, () => expect(test.press('Tab', options)).toBe(true))
    }
  })

  it('예문의 글에서 Shift+Tab, 하위 예문에서 Tab은 아무것도 바꾸지 않는다', () => {
    open('(1) 하|나')
    expectNoChange(test, () => expect(test.press('Tab', SHIFT)).toBe(true))
    test.destroy()
    open('(1) ', '가. 하|나')
    expectNoChange(test, () => expect(test.press('Tab')).toBe(true))
  })

  it('일반 문단의 Tab은 건드리지 않는다', () => {
    open('문|단', '(1) 하나')
    expect(test.press('Tab')).toBe(false)
    expect(test.press('Tab', SHIFT)).toBe(false)
  })
})

describe('이어서 쓰기 (Enter)', () => {
  it('하위 예문의 끝에서는 다음 하위 예문을 만들고 뒤의 기호를 다시 매긴다', () => {
    open('(1) ', '가. 하나|', '나. 둘')
    expectAction(() => test.press('Enter'), '(1) ', '가. 하나', '나. |', '다. 둘')
  })

  it('하위 예문의 중간에서는 뒤쪽 글이 새 하위 예문으로 간다', () => {
    open('(1) 예문', '가. 앞|뒤')
    const [exampleId, subExampleId] = test.ids()
    expectAction(() => test.press('Enter'), '(1) 예문', '가. 앞', '나. |뒤')
    expect(test.ids().slice(0, 2)).toEqual([exampleId, subExampleId])
  })

  it('하위 예문의 맨 앞에서는 글이 원래 id를 지킨다', () => {
    open('(1) ', '가. |하나')
    const id = test.ids()[1]
    expectAction(() => test.press('Enter'), '(1) ', '가. ', '나. |하나')
    expect(test.ids()[2]).toBe(id)
  })

  it('거듭 눌러 나눈 하위 예문의 id가 모두 다르다', () => {
    open('(1) ', '가. 일|이삼')
    test.press('Enter')
    test.editor.commands.setTextSelection(test.editor.state.selection.from + 1)
    test.press('Enter')
    expect(test.lines()).toEqual(['(1) ', '가. 일', '나. 이', '다. |삼'])
    expectSoundDocument()
  })

  it('선택한 글을 지우고 나눈다', () => {
    open('(1) ', '가. 앞|가운데|뒤')
    expectAction(() => test.press('Enter'), '(1) ', '가. 앞', '나. |뒤')
  })

  it('여러 하위 예문에 걸쳐 선택하면 선택한 글만 지우고 나눈다', () => {
    open('(1) ', '가. 앞|하나', '나. 둘', '다. 셋|뒤', '라. 넷')
    expectAction(() => test.press('Enter'), '(1) ', '가. 앞', '나. |뒤', '다. 넷')
  })

  it('빈 하위 예문에서는 그것을 지우고 예문 아래로 나온다', () => {
    open('(1) ', '가. 하나', '나. |', '(2) 다음')
    expectAction(() => test.press('Enter'), '(1) ', '가. 하나', '|', '(2) 다음')
  })

  it('가운데의 빈 하위 예문에서도 예문을 나누지 않고 아래로 나온다', () => {
    open('(1) ', '가. 하나', '나. |', '다. 셋')
    expectAction(() => test.press('Enter'), '(1) ', '가. 하나', '나. 셋', '|')
  })

  it('하나뿐인 빈 하위 예문에서는 번호 줄을 남기고 나온다', () => {
    open('(1) ', '가. |')
    expectAction(() => test.press('Enter'), '(1) ', '|')
  })

  it('하위 예문이 없는 예문에서는 글을 나누지 않고 아래로 나온다', () => {
    open('(1) 하|나', '문단')
    expectAction(() => test.press('Enter'), '(1) 하나', '|', '문단')
  })

  it('바로 아래에 빈 문단이 있으면 새로 만들지 않고 그리로 간다', () => {
    open('(1) 하나|', '', '문단')
    test.press('Enter')
    expect(test.lines()).toEqual(['(1) 하나', '|', '문단'])
  })

  it('하위 예문이 있는 예문의 글 끝에서는 첫 하위 예문 앞에 새로 만든다', () => {
    open('(1) 예문|', '가. 하나')
    expectAction(() => test.press('Enter'), '(1) 예문', '가. |', '나. 하나')
  })

  it('서식을 이어 간다', () => {
    open('(1) ', '가. |하나|')
    test.editor.commands.toggleBold()
    test.editor.commands.setTextSelection(test.editor.state.selection.to)
    test.press('Enter')
    test.type('둘')
    expect(test.editor.getHTML()).toContain('<strong>둘</strong>')
  })

  it('일반 문단의 Enter는 문단을 나눈다', () => {
    open('앞|뒤', '(1) 하나')
    expectAction(() => test.press('Enter'), '앞', '|뒤', '(1) 하나')
  })
})

describe('지우기 (Backspace, Delete)', () => {
  it.each([
    ['가운데', ['(1) ', '가. 하나', '나. |', '다. 셋'], ['(1) ', '가. 하나|', '나. 셋']],
    ['예문의 글 바로 뒤', ['(1) 예문', '가. |', '나. 둘'], ['(1) 예문|', '가. 둘']],
    ['맨 앞', ['문단', '(1) ', '가. |', '나. 둘'], ['문단', '(1) |', '가. 둘']],
    ['문서의 맨 앞', ['(1) ', '가. |', '나. 둘'], ['(1) |', '가. 둘']],
    ['하나뿐인', ['(1) ', '가. |', '문단'], ['(1) |', '문단']],
  ])('%s 빈 하위 예문을 지우고 커서를 앞쪽 글의 끝으로 옮긴다', (_name, before, after) => {
    open(...before)
    expectAction(() => test.press('Backspace'), ...after)
  })

  it('하위 예문이 없는 빈 예문은 일반 문단으로 바꾼다', () => {
    open('(1) 하나', '(2) |', '(3) 셋')
    expectAction(() => test.press('Backspace'), '(1) 하나', '|', '(2) 셋')
  })

  it.each([
    ['앞이 문단인 곳', ['문단', '(1) |', '가. 하나']],
    ['앞이 예문인 곳', ['(1) 하나', '(2) |', '가. 둘', '나. 셋']],
    ['문서의 맨 앞', ['(1) |', '가. 하나']],
  ])('하위 예문이 있는 예문의 빈 글에서는 그대로 둔다: %s', (_name, lines) => {
    open(...lines)
    for (const options of [{}, CTRL, SHIFT]) {
      expectNoChange(test, () => expect(test.press('Backspace', options)).toBe(true))
    }
  })

  it.each([
    ['빈 글에서', ['문단', '', '(1) |', '가. 하나'], ['문단', '(1) |', '가. 하나']],
    ['첫 하위 예문의 맨 앞에서', ['', '(1) ', '가. |하나'], ['(1) ', '가. |하나']],
  ])('하위 예문이 있는 빈 글의 예문도 %s 바로 위의 빈 문단만 지운다', (_name, before, after) => {
    open(...before)
    expectAction(() => test.press('Backspace'), ...after)
  })

  it('글이 있는 하위 예문의 맨 앞에서는 앞쪽 글과 합친다', () => {
    open('(1) 예문', '가. 하나', '나. |둘/셋', '다. 넷')
    expectAction(() => test.press('Backspace'), '(1) 예문', '가. 하나|둘/셋', '나. 넷')
  })

  it('예문 아래 문단의 맨 앞에서는 예문의 끝과 합친다', () => {
    open('(1) 예문', '가. 하나/', '|문단')
    expectAction(() => test.press('Backspace'), '(1) 예문', '가. 하나/|문단')
  })

  it('예문 앞의 빈 문단을 지운다', () => {
    open('문단', '', '(1) |하나')
    expectAction(() => test.press('Backspace'), '문단', '(1) |하나')
  })

  it.each([
    ['앞이 문단인 예문', ['문단', '(1) |하/나']],
    ['앞이 예문인 예문', ['(1) 하나', '(2) |둘']],
    ['앞이 예문인 첫 하위 예문', ['(1) ', '가. 하나', '(2) ', '가. |둘', '나. 셋']],
    ['문서의 맨 앞에 있는 예문', ['(1) |하나']],
  ])('%s의 맨 앞에서는 거듭 눌러도 그대로 둔다', (_name, lines) => {
    open(...lines)
    for (const options of [{}, CTRL, SHIFT]) {
      test.press('Backspace', options)
      test.press('Backspace', options)
      expect(test.lines()).toEqual(lines)
    }
  })

  it.each([
    ['앞이 문단일 때', ['문단|', '(1) 하나']],
    ['앞이 예문일 때', ['(1) 하나|', '(2) 둘']],
    ['앞이 하위 예문일 때', ['(1) ', '가. 하나|', '(2) ', '가. 둘', '나. 셋']],
  ])('뒤에 예문이 오면 Delete를 거듭 눌러도 그대로 둔다: %s', (_name, lines) => {
    open(...lines)
    test.press('Delete')
    test.press('Delete')
    expect(test.lines()).toEqual(lines)
  })

  it('예문 앞의 빈 문단에서 Delete를 누르면 그 문단을 지운다', () => {
    open('문단', '|', '(1) 하나')
    expectAction(() => test.press('Delete'), '문단', '(1) |하나')
  })

  it('예문 안과 예문 뒤의 문단은 Delete로 합친다', () => {
    open('(1) 예문|', '가. 하나', '문단')
    test.press('Delete')
    expect(test.lines()).toEqual(['(1) 예문|하나', '문단'])
    test.editor.commands.setTextSelection(7)
    test.press('Delete')
    expect(test.lines()).toEqual(['(1) 예문하나|문단'])
    expectSoundDocument()
  })

  it('빈 글의 끝에서 Delete를 눌러도 하위 예문을 예문의 글로 끌어올리지 않는다', () => {
    open('(1) |', '가. 하나')
    const { doc } = test.editor.state
    test.press('Delete')
    expect(test.editor.state.doc.eq(doc)).toBe(true)
  })

  it.each(['Backspace', 'Delete', '입력'])(
    '어디부터 어디까지 선택해 %s해도 예문의 글 줄과 선택하지 않은 글이 남는다',
    (key) => {
      const lines = ['앞', '(1) 하나', '가. 둘', '나. 셋', '(2) ', '가. 넷', '뒤']
      open(...lines)
      const positions: number[] = []
      test.editor.state.doc.descendants((node, pos) => {
        if (!node.isTextblock) return
        for (let i = 0; i <= node.content.size; i++) positions.push(pos + 1 + i)
      })
      const textOf = (from: number, to: number) => test.editor.state.doc.textBetween(from, to)
      const failures: string[] = []
      const original = test.editor.state.doc

      for (const from of positions) {
        for (const to of positions.filter((pos) => pos > from)) {
          const { state, view } = test.editor
          view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, from, to)))
          view.dispatch(closeHistory(test.editor.state.tr))
          const rest = textOf(0, from) + textOf(to, original.content.size)

          if (key === '입력') test.type('x')
          else test.press(key)
          const { doc } = test.editor.state
          if (textOf(0, doc.content.size) !== (key === '입력' ? insertedAt(rest, from) : rest)) {
            failures.push(`${from}-${to}: ${test.lines().join(' / ')}`)
          }
          expectSoundDocument()

          test.undo()
          expect(test.editor.state.doc.eq(original)).toBe(true)
        }
      }
      expect(failures).toEqual([])

      function insertedAt(rest: string, from: number) {
        const head = textOf(0, from)
        return `${head}x${rest.slice(head.length)}`
      }
    },
  )

  it('예문과 문단에 걸쳐 선택해 지워도 선택하지 않은 글은 남는다', () => {
    open('앞|문단', '(1) 예문', '가. 하나|둘/셋', '나. 넷')
    test.press('Backspace')
    expect(test.editor.getText({ blockSeparator: '' }).replace('\n', '/')).toBe('앞둘/셋넷')
    expectSoundDocument()
  })

  it('전체를 선택해 지우면 올바른 빈 문서가 남는다', () => {
    open('(1) 예문', '가. 하나', '나. 둘')
    test.press('a', CTRL)
    test.press('Backspace')
    expect(test.editor.getText({ blockSeparator: '' })).toBe('')
    expectSoundDocument()
  })
})

describe('줄바꿈 (Shift+Enter)', () => {
  it.each([
    ['예문', ['(1) 앞|뒤'], ['(1) 앞/|뒤']],
    ['하위 예문', ['(1) ', '가. 하나|', '나. 둘'], ['(1) ', '가. 하나/|', '나. 둘']],
  ])('%s 안에서 줄을 바꾼다', (_name, before, after) => {
    open(...before)
    expectAction(() => test.press('Enter', SHIFT), ...after)
    expect(test.dom.querySelector('br')).not.toBeNull()
  })

  it('일반 문단에서는 아무것도 하지 않는다', () => {
    open('앞|뒤')
    test.press('Enter', SHIFT)
    expect(test.lines()).toEqual(['앞|뒤'])
  })

  it('일반 문단에 줄바꿈을 붙여 넣어도 예문이 생기지 않는다', () => {
    open('|')
    test.editor.view.pasteHTML('<p>하나<br>둘</p>', new Event('paste') as ClipboardEvent)
    expect(test.lines()).toEqual(['하나 둘|'])
  })
})

describe('문서의 처음과 끝', () => {
  function atEdgeLine() {
    // jsdom은 글의 위치를 계산하지 못하므로 커서가 첫 줄이나 끝 줄에 있다고 정한다.
    vi.spyOn(test.editor.view, 'endOfTextblock').mockReturnValue(true)
  }

  it('맨 앞 예문에서 ↑를 누르면 그 위에 문단을 만든다', () => {
    open('(1) 하|나', '가. 둘')
    atEdgeLine()
    expectAction(() => test.press('ArrowUp'), '|', '(1) 하나', '가. 둘')
  })

  it('맨 끝 예문에서 ↓를 누르면 그 아래에 문단을 만든다', () => {
    open('(1) 하나', '가. 둘|')
    atEdgeLine()
    expectAction(() => test.press('ArrowDown'), '(1) 하나', '가. 둘', '|')
  })

  it.each([
    ['앞에 문단이 있으면', ['문단', '(1) 하|나', '문단']],
    ['예문의 가운데에서는', ['(1) 예문', '가. 하|나', '나. 둘']],
  ])('%s 문단을 만들지 않는다', (_name, lines) => {
    open(...lines)
    atEdgeLine()
    test.press('ArrowUp')
    test.press('ArrowDown')
    expect(test.lines()).toHaveLength(lines.length)
  })

  it.each([
    ['위', 5, ['|', '(1) 하나']],
    ['아래', 200, ['(1) 하나', '|']],
  ])('예문 %s의 빈 곳을 누르면 문단을 만든다', (_name, clientY, after) => {
    open('(1) 하나|')
    vi.spyOn(test.dom.firstElementChild!, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 50, 100, 50),
    )
    test.dom.dispatchEvent(new MouseEvent('click', { clientY, bubbles: true }))
    expect(test.lines()).toEqual(after)
  })
})

describe('번호와 한 줄에 놓이는 첫 하위 예문', () => {
  /** 예문마다 첫 하위 예문이 번호와 한 줄에 놓이는지 화면에서 읽는다. */
  function onNumberLine(): boolean[] {
    const examples = [...test.dom.querySelectorAll('.example')]
    return examples.map(({ classList }) => classList.contains('sub-on-number-line'))
  }

  it('예문의 글이 비어 있고 하위 예문이 있을 때만 한 줄에 둔다', () => {
    open('(1) ', '가. 하나', '(2) 둘', '가. 셋', '(3) ', '(4) 넷|')
    expect(onNumberLine()).toEqual([true, false, false, false])
    test.press('Tab')
    expect(onNumberLine()).toEqual([true, false, false, true])
    test.undo()
    expect(onNumberLine()).toEqual([true, false, false, false])
  })

  it('예문의 글을 쓰면 하위 예문이 아래 줄로 내려가고, 다 지우면 돌아온다', () => {
    open('(1) |', '가. 하나')
    test.type('둘')
    expect(test.lines()).toEqual(['(1) 둘|', '가. 하나'])
    expect(onNumberLine()).toEqual([false])
    test.undo()
    expect(onNumberLine()).toEqual([true])
  })

  it('한글을 조합해서 써도 하위 예문이 아래 줄로 내려간다', () => {
    open('(1) |', '가. 하나')
    const composition = test.compose('밥')
    composition.end()
    // 키가 오면 편집기가 화면에서 바뀐 글을 문서에 반영한다.
    test.press('Shift')
    expect(test.lines()).toEqual(['(1) 밥|', '가. 하나'])
    expect(onNumberLine()).toEqual([false])
  })

  /** jsdom은 줄 배치를 계산하지 못하므로, 줄바꿈마다 줄이 나뉘는 것으로 본다. */
  function measureLines() {
    const { view } = test.editor
    vi.spyOn(view, 'coordsAtPos').mockImplementation((pos) => {
      const $pos = view.state.doc.resolve(pos)
      const before = $pos.parent.textBetween(0, $pos.parentOffset, '', '/')
      const top = (before.split('/').length - 1) * 20
      return { left: 0, right: 0, top, bottom: top + 20 }
    })
  }

  /** 브라우저가 커서를 옮기기 전에 편집기가 미리 옮긴 것. 브라우저에 맡겼으면 빈 배열이다. */
  function movesBefore(key: string, options: KeyboardEventInit = {}): string[] {
    const moves: string[] = []
    // jsdom에는 없는 기능이다.
    const selection = document.getSelection()!
    selection.modify = (...args) => moves.push(args.join(' '))
    expect(test.press(key, options)).toBe(false)
    Reflect.deleteProperty(selection, 'modify')
    return moves
  }

  const DOWN = 'forward line'
  const UP = 'backward line'

  it.each([
    ['위 문단에서 ↓', ['앞|', '(1) ', '가. 하나'], 'ArrowDown', [DOWN]],
    ['위 예문의 마지막 줄에서 ↓', ['(1) ', '가. 하나/둘|', '(2) ', '가. 셋'], 'ArrowDown', [DOWN]],
    ['위 예문의 마지막이 아닌 줄에서 ↓', ['(1) ', '가. 하|나/둘', '(2) ', '가. 셋'], 'ArrowDown', []],
    ['번호 뒤에서 ↓', ['(1) |', '가. 하나', '나. 둘'], 'ArrowDown', [DOWN]],
    ['번호 뒤에서 ↓, 다음 줄도 같은 모양', ['(1) |', '가. 하나', '(2) ', '가. 둘'], 'ArrowDown', [DOWN, DOWN]],
    ['번호 뒤에서 ↓, 하위 예문이 두 줄', ['(1) |', '가. 하나/둘', '(2) ', '가. 셋'], 'ArrowDown', [DOWN]],
    ['예문의 글이 있는 예문의 위에서 ↓', ['앞|', '(1) 예문', '가. 하나'], 'ArrowDown', []],
    ['첫 하위 예문의 첫 줄에서 ↑', ['앞', '(1) ', '가. 하|나/둘'], 'ArrowUp', [UP]],
    ['첫 하위 예문의 둘째 줄에서 ↑', ['앞', '(1) ', '가. 하나/둘|'], 'ArrowUp', []],
    ['둘째 하위 예문에서 ↑', ['앞', '(1) ', '가. 하나', '나. 둘|'], 'ArrowUp', []],
    ['예문의 글이 있을 때 ↑', ['앞', '(1) 예문', '가. 하나|'], 'ArrowUp', []],
    ['번호 뒤에서 End', ['(1) |', '가. 하나'], 'End', ['forward character']],
    ['하위 예문에서 End', ['(1) ', '가. |하나'], 'End', []],
  ])('커서가 그 줄을 한 줄로 지나간다: %s', (_name, lines, key, moves) => {
    open(...lines)
    measureLines()
    expect(movesBefore(key)).toEqual(moves.map((move) => `move ${move}`))
    expect(movesBefore(key, SHIFT)).toEqual(moves.map((move) => `extend ${move}`))
  })

  it('맨 앞 예문의 첫 하위 예문에서 ↑를 누르면 그 위에 문단을 만든다', () => {
    open('(1) ', '가. 하|나')
    vi.spyOn(test.editor.view, 'endOfTextblock').mockReturnValue(true)
    expectAction(() => test.press('ArrowUp'), '|', '(1) ', '가. 하나')
  })

  it('맨 끝 예문의 번호 뒤에서 ↓를 누르면 그 아래에 문단을 만든다', () => {
    open('(1) |', '가. 하나')
    measureLines()
    expectAction(() => test.press('ArrowDown'), '(1) ', '가. 하나', '|')
  })

  it.each([
    ['하위 예문이 두 줄이면', ['(1) |', '가. 하나/둘']],
    ['하위 예문이 둘이면', ['(1) |', '가. 하나', '나. 둘']],
  ])('맨 끝 예문이라도 %s ↓로 문단을 만들지 않는다', (_name, lines) => {
    open(...lines)
    measureLines()
    expectNoChange(test, () => expect(movesBefore('ArrowDown')).toEqual([`move ${DOWN}`]))
  })
})

describe('편집기의 기본 단축키', () => {
  it('문단으로 바꾸는 단축키가 예문의 구조를 바꾸지 않는다', () => {
    const lines = ['(1) 예문', '가. 하|나', '나. 둘']
    open(...lines)
    test.press('0', { ctrlKey: true, altKey: true })
    expect(test.lines()).toEqual(lines)
  })
})

describe('번호 표시', () => {
  it('번호와 기호를 문서 내용과 속성에 넣지 않는다', () => {
    open('(1) 예문', '가. 하나|')
    expect(test.editor.state.doc.textContent).toBe('예문하나')
    test.editor.state.doc.descendants((node) => {
      expect(Object.keys(node.attrs).filter((name) => name !== 'id')).toEqual([])
    })
    expect(test.editor.getHTML()).not.toContain('(1)')
  })

  it('번호와 기호는 편집할 수 없는 요소다', () => {
    open('(1) 예문', '가. 하나|')
    const markers = [...test.dom.querySelectorAll('.example-marker, .sub-example-marker')]
    expect(markers.map((marker) => marker.textContent)).toEqual(['(1)', '가.'])
    expect(markers.every((marker) => marker.getAttribute('contenteditable') === 'false')).toBe(true)
  })

  it('계산 결과를 편집기 상태에서 id로 찾는다', () => {
    open('(1) 하나', '(2) 예문', '가. 둘|')
    const [, , subExampleId = ''] = test.ids()
    expect(getNumbering(test.editor.state).get(subExampleId)?.referenceText).toBe('(2가)')
  })

  it('id가 겹치는 내용이 들어오면 새 id를 발급한다', () => {
    open('(1) 예문', '가. 하나', '|')
    const example = test.editor.state.doc.firstChild!
    test.editor.view.dispatch(test.editor.state.tr.insert(0, example))
    expect(test.lines()).toEqual(['(1) 예문', '가. 하나', '(2) 예문', '가. 하나', '|'])
    expectSoundDocument()
  })
})

describe('실행 취소', () => {
  it('빠르게 이어서 한 동작도 하나씩 되돌린다', () => {
    open('|')
    const steps = [test.lines()]
    const run = (action: () => void) => {
      action()
      steps.push(test.lines())
    }
    run(() => test.press('Enter', CTRL))
    run(() => test.press('Enter', ALT))
    test.type('하나')
    steps.push(test.lines())
    run(() => test.press('Enter'))
    run(() => test.press('Enter'))
    run(() => test.press('Enter', CTRL))

    expect(test.lines()).toEqual(['(1) ', '가. 하나', '(2) |'])
    // '하나'를 입력한 것은 바로 앞의 Alt+Enter와 함께 되돌아간다.
    for (const expected of [steps[5], steps[4], steps[3], steps[1], steps[0]]) {
      test.undo()
      expect(test.lines()).toEqual(expected)
      expectSoundDocument()
    }
  })
})

describe('전체를 선택한 뒤의 id', () => {
  function selectFromStartToEnd() {
    const { state, view } = test.editor
    const start = Selection.atStart(state.doc).from
    const end = Selection.atEnd(state.doc).to
    view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, start, end)))
    view.dispatch(closeHistory(view.state.tr))
  }

  it.each([
    ['글이 하위 예문 하나뿐일 때 Enter', ['(1) ', '가. 하나'], 'Enter', {}, ['(1) ', '|']],
    ['빈 예문에서 Alt+Enter', ['(1) ', '가. '], 'Enter', ALT, ['(1) ', '가. ', '나. |']],
    ['빈 예문에서 Ctrl+Enter', ['(1) ', '가. '], 'Enter', CTRL, ['(1) ', '가. ', '(2) |']],
  ])('%s를 눌러도 남은 것의 id를 지킨다', (_name, lines, key, options, after) => {
    open(...lines)
    selectFromStartToEnd()
    const ids = test.ids()
    expectAction(() => test.press(key, options), ...after)
    expect(ids).toEqual(expect.arrayContaining(test.ids().slice(0, after.includes('|') ? 1 : 2)))
  })

  it('하위 예문의 글을 모두 선택하고 Enter를 누른 뒤 다시 실행해도 id가 같다', () => {
    open('(1) ', '가. |하나|')
    expectAction(() => test.press('Enter'), '(1) ', '가. ', '나. |')
  })

  it('전체를 선택해 지우면 빈 문단 하나가 남는다', () => {
    open('(1) 예문', '가. 하|나')
    const lines = test.lines()
    test.press('a', CTRL)
    test.press('Backspace')
    expect(test.lines()).toEqual(['|'])
    test.undo()
    expect(test.lines().map(withoutCursor)).toEqual(lines.map(withoutCursor))
  })
})

describe('한글 조합 중의 키', () => {
  it.each(['Process', 'Enter'])('조합 중에 온 Enter(%s)는 넘기고 조합이 끝난 뒤 한 번만 나눈다', (key) => {
    open('(1) ', '가. |')
    const composition = test.compose('밥')
    test.press(key, { keyCode: 229, isComposing: true })
    expect(test.ids()).toHaveLength(2)

    composition.end()
    test.press('Enter')
    expect(test.lines()).toEqual(['(1) ', '가. 밥', '나. |'])
    expectSoundDocument()
  })

  it.each(['Process', 'Tab'])('조합 중에 온 Tab(%s)은 넘기고 조합이 끝난 뒤 한 번만 바꾼다', (key) => {
    open('(1) |')
    const composition = test.compose('밥')
    const handled = test.press(key, { isComposing: true })
    // 입력기가 가져가지 않은 Tab은 초점을 옮기지 못하게 막아야 한다.
    expect(handled).toBe(key === 'Tab')
    expect(test.dom.querySelector('.sub-example')).toBeNull()

    composition.end()
    expect(test.press('Tab')).toBe(true)
    expect(test.lines()).toEqual(['(1) ', '가. 밥|'])
    test.undo()
    expect(test.lines()).toEqual(['(1) 밥|'])
    expectSoundDocument()
  })

  it.each(['Process', 'Enter'])(
    '조합 중에 온 Alt+Enter(%s)는 넘기고 조합이 끝난 뒤 한 번만 추가한다',
    (key) => {
      open('(1) |')
      const composition = test.compose('밥')
      const handled = test.press(key, { keyCode: 229, isComposing: true, ...ALT })
      // 입력기가 가져가지 않은 Alt+Enter는 브라우저가 문단을 나누지 못하게 막아야 한다.
      expect(handled).toBe(key === 'Enter')
      expect(test.dom.querySelector('.sub-example')).toBeNull()

      composition.end()
      test.press('Enter', ALT)
      expect(test.lines()).toEqual(['(1) 밥', '가. |'])
      expectSoundDocument()
      test.undo()
      expect(test.lines()).toEqual(['(1) 밥|'])
    },
  )
})
