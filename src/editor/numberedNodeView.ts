import type { NodeViewRenderer } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import type { Decoration } from '@tiptap/pm/view'
import { hasSubOnNumberLine, isExample } from './exampleCommands'
import { startDrag } from './exampleDrag'
import { getDisplayText } from './exampleNumbering'

/**
 * 번호나 기호를 글 앞에 따로 그리는 화면을 만든다.
 * 번호는 글과 분리된 요소라서 편집되지 않고, 마우스로 끌어서 옮기는 손잡이가 된다.
 */
export function createNumberedNodeView(className: 'example' | 'sub-example'): NodeViewRenderer {
  return ({ node: initialNode, decorations: initialDecorations, view, getPos }) => {
    const dom = document.createElement('div')
    dom.className = className

    const marker = document.createElement('span')
    marker.className = `${className}-marker`
    marker.setAttribute('contenteditable', 'false')
    marker.addEventListener('mousedown', (event) => {
      const pos = getPos()
      if (pos !== undefined) startDrag(view, pos, event)
    })

    const contentDOM = document.createElement('div')
    contentDOM.className = `${className}-content`

    dom.append(marker, contentDOM)

    const show = (node: ProseMirrorNode, decorations: readonly Decoration[]) => {
      const text = getDisplayText(decorations)
      if (marker.textContent !== text) marker.textContent = text
      dom.classList.toggle('sub-on-number-line', isExample(node) && hasSubOnNumberLine(node))
    }
    show(initialNode, initialDecorations)

    return {
      dom,
      contentDOM,
      update(node, decorations) {
        if (node.type !== initialNode.type) return false
        show(node, decorations)
        return true
      },
      ignoreMutation: (mutation) => {
        if (mutation.type === 'selection') return false
        // 브라우저가 글을 지우면서 번호 요소까지 없앤 것이다. 편집기가 알아야 다시 그린다.
        if (mutation.type === 'childList' && mutation.target === dom) return false
        // 번호가 바뀐 것을 사용자가 글을 고친 것으로 읽지 않게 한다.
        return !contentDOM.contains(mutation.target)
      },
    }
  }
}
