import type { NodeViewRenderer } from '@tiptap/core'
import type { Decoration } from '@tiptap/pm/view'
import { getDisplayText, isBroken } from './exampleNumbering'

/**
 * 참조나 인용처럼 글자를 고칠 수 없는 한 단위의 화면을 만든다.
 * 보여 줄 글자와 오류인지는 decoration으로 받는다.
 */
export function createChipNodeView(className: 'reference' | 'citation'): NodeViewRenderer {
  return ({ node: initialNode, decorations: initialDecorations }) => {
    const dom = document.createElement('span')

    const show = (decorations: readonly Decoration[]) => {
      const text = getDisplayText(decorations)
      if (dom.textContent !== text) dom.textContent = text
      dom.className = isBroken(decorations) ? `${className} broken` : className
    }
    show(initialDecorations)

    return {
      dom,
      update(node, decorations) {
        if (node.type !== initialNode.type) return false
        show(decorations)
        return true
      },
    }
  }
}
