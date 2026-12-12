import type { EditorView } from '@tiptap/pm/view'

/** 조합이 끝나고 그 글이 문서에 반영된 다음에 실행한다. */
export function afterComposition(view: EditorView, action: () => void) {
  const run = () => {
    if (!view.isDestroyed && !view.composing) action()
  }
  view.dom.addEventListener('compositionend', () => setTimeout(run), { once: true })
}
