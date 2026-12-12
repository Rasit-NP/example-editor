import type { NodeViewRenderer } from '@tiptap/core'
import type { Decoration } from '@tiptap/pm/view'
import { getDisplayText } from './exampleNumbering'

/**
 * 번호나 기호를 글 앞에 따로 그리는 화면을 만든다.
 * 번호는 글과 분리된 요소라서 편집되지 않고, 나중에 마우스로 끄는 손잡이로 쓸 수 있다.
 */
export function createNumberedNodeView(className: 'example' | 'sub-example'): NodeViewRenderer {
  return ({ node: initialNode, decorations: initialDecorations }) => {
    const dom = document.createElement('div')
    dom.className = className

    const marker = document.createElement('span')
    marker.className = `${className}-marker`
    marker.setAttribute('contenteditable', 'false')

    const contentDOM = document.createElement('div')
    contentDOM.className = `${className}-content`

    dom.append(marker, contentDOM)

    const showNumber = (decorations: readonly Decoration[]) => {
      const text = getDisplayText(decorations)
      if (marker.textContent !== text) marker.textContent = text
    }
    showNumber(initialDecorations)

    return {
      dom,
      contentDOM,
      update(node, decorations) {
        if (node.type !== initialNode.type) return false
        showNumber(decorations)
        return true
      },
      // 번호가 바뀐 것을 사용자가 글을 고친 것으로 읽지 않게 한다.
      ignoreMutation: (mutation) =>
        mutation.type !== 'selection' && !contentDOM.contains(mutation.target),
    }
  }
}
