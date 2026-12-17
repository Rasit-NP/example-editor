export interface Modal {
  close: () => void
}

/**
 * 창을 띄우고, 떠 있는 동안 창 밖의 입력을 모두 막는다. Esc를 눌러도 닫힌다.
 * `onClose`는 어떻게 닫든 화면에서 없앤 다음에 한 번만 부른다.
 */
export function openModal(dom: HTMLDialogElement, onClose: () => void): Modal {
  let isOpen = true
  const close = () => {
    if (!isOpen) return
    isOpen = false
    dom.close()
    dom.remove()
    swallowRepeatedKey()
    onClose()
  }

  dom.addEventListener('keydown', (event) => {
    // Chrome은 초점이 창에 있어도 Ctrl+Z와 Ctrl+Y로 편집기의 글을 되돌린다.
    const isUndo = event.ctrlKey && ['KeyZ', 'KeyY'].includes(event.code)
    // 창을 띄운 키를 계속 누르고 있어도 버튼이 눌리지 않게 한다.
    // 입력 칸에서는 글자를 이어서 지우고, 읽는 글에서는 이어서 스크롤할 수 있다.
    const { target } = event
    const isControl =
      target instanceof HTMLButtonElement ||
      target instanceof HTMLSelectElement ||
      (target instanceof HTMLElement && target.localName === 'summary')
    const isRepeated = event.repeat && isControl
    if (isRepeated || isUndo) event.preventDefault()
  })
  // Esc로 닫을 때 온다. 브라우저가 묻지 않고 닫으면 `close`만 온다.
  dom.addEventListener('cancel', close)
  dom.addEventListener('close', close)

  document.body.append(dom)
  dom.showModal()
  return { close }
}

/** 창을 닫은 키를 계속 누르고 있어도, 초점이 돌아간 편집기에 이어서 입력되지 않게 한다. */
function swallowRepeatedKey() {
  const listener = new AbortController()
  const options = { capture: true, signal: listener.signal }
  window.addEventListener(
    'keydown',
    (event) => {
      if (!event.repeat) {
        listener.abort()
        return
      }
      event.preventDefault()
      event.stopPropagation()
    },
    options,
  )
  window.addEventListener('keyup', () => listener.abort(), options)
}
