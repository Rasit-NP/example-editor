import { undoDepth } from '@tiptap/pm/history'
import { expect } from 'vitest'
import type { TestEditor } from './testEditor'

/** 예문과 하위 예문의 내용을 id로 찾는다. 하위 예문이 떠나거나 들어온 예문은 본문만 비교한다. */
function contentById(test: TestEditor): Map<string, unknown> {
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
export function expectMove(test: TestEditor, action: () => void, ...after: string[]) {
  const before = test.lines()
  const idsBefore = test.ids()
  const contents = contentById(test)
  const depth = undoDepth(test.editor.state)

  action()
  expect(test.lines()).toEqual(after)
  expect(contentById(test)).toEqual(contents)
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
export function expectNoChange(test: TestEditor, action: () => void) {
  const { doc } = test.editor.state
  const lines = test.lines()
  const depth = undoDepth(test.editor.state)
  action()
  expect(test.editor.state.doc.eq(doc)).toBe(true)
  expect(test.lines()).toEqual(lines)
  expect(undoDepth(test.editor.state)).toBe(depth)
}
