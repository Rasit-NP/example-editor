import type { EditorView } from '@tiptap/pm/view'

/**
 * 한글을 조합하는 중에 누른 키인지 본다. 그런 키는 입력기의 것이라 창이나 목록이 받으면 안 된다.
 * 예를 들어 조합하는 중의 Enter는 글자를 확정하기만 한다.
 */
export function isDuringComposition({ isComposing, keyCode }: KeyboardEvent): boolean {
  return isComposing || keyCode === 229
}

/** 조합이 끝나고 그 글이 문서에 반영된 다음에 실행한다. */
export function afterComposition(view: EditorView, action: () => void) {
  const run = () => {
    if (!view.isDestroyed && !view.composing) action()
  }
  view.dom.addEventListener('compositionend', () => setTimeout(run), { once: true })
}

/** 조합이 끝났다는 알림이 오지 않을 때 기다리는 시간(ms) */
const COMPOSITION_TIMEOUT = 300

/** 조합 중이던 글자를 문서에 확정한다. 저장이 막히지 않게, 끝났는지 알 수 없어도 오래 기다리지 않는다. */
export function finishComposition(view: EditorView): Promise<void> {
  if (!view.composing) return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      view.focus()
      resolve()
    }
    const timer = setTimeout(done, COMPOSITION_TIMEOUT)
    afterComposition(view, () => {
      clearTimeout(timer)
      done()
    })
    view.dom.blur()
  })
}
