import { Node } from '@tiptap/core'
import { NodeSelection, type Command, type EditorState } from '@tiptap/pm/state'
import { createChipNodeView } from './chipNodeView'
import { getBrokenCitations } from './citationDisplay'
import { getBrokenReferences } from './exampleNumbering'

/**
 * 예문이나 하위 예문을 가리키는 참조. 가리키는 것의 id만 저장하고 번호는 저장하지 않는다.
 * 묶음·범위 참조는 여러 개를 가리킨다. 지워진 것의 id도 그대로 두어서, 되돌아오면 다시 보인다.
 * 보여 줄 글자는 `ExampleNumbering`이 문서나 표기 설정이 바뀔 때마다 decoration으로 전한다.
 */
export const Reference = Node.create({
  name: 'reference',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      targetIds: {
        default: [],
        parseHTML: readTargetIds,
        renderHTML: ({ targetIds }) =>
          targetIds.length > 0 ? { 'data-target-ids': targetIds.join(' ') } : {},
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-type="reference"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', { 'data-type': 'reference', ...HTMLAttributes }]
  },

  addNodeView() {
    return createChipNodeView('reference')
  },
})

/** HTML의 참조가 가리키는 것. 하나만 가리키던 때의 HTML도 읽는다. */
function readTargetIds(element: HTMLElement): string[] {
  const ids = element.getAttribute('data-target-ids') ?? element.getAttribute('data-target-id')
  return ids?.split(' ').filter((id) => id !== '') ?? []
}

/** 가리키는 것이 모두 사라진 참조와 인용의 위치. 문서 순서대로 늘어놓는다. */
export function getBrokenPositions(state: EditorState): readonly number[] {
  return [...getBrokenReferences(state), ...getBrokenCitations(state)].sort((a, b) => a - b)
}

/** 선택한 곳 다음에 있는 오류 참조나 인용을 선택하고 화면에 보여 준다. 마지막 다음에는 처음으로 돌아간다. */
export const selectNextBroken: Command = (state, dispatch) => {
  const positions = getBrokenPositions(state)
  const next = positions.find((pos) => pos >= state.selection.to) ?? positions[0]
  if (next === undefined) return false
  dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, next)).scrollIntoView())
  return true
}
