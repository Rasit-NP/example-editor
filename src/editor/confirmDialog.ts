interface ConfirmOptions {
  /** 화면을 읽어 주는 도구에 알릴 창의 이름 */
  label: string
  message: string
  confirmLabel: string
  /** 창을 닫은 다음에 한 번만 부른다. */
  onClose: (confirmed: boolean) => void
}

export interface ConfirmDialog {
  /** 묻는 것을 그만두고 [취소]를 누른 것과 같이 닫는다. */
  cancel: () => void
}

/**
 * 계속할지 묻는 창을 띄운다. 처음에는 [취소]에 초점이 있고 Esc는 [취소]와 같다.
 * 창이 떠 있는 동안 브라우저가 창 밖의 입력을 모두 막는다.
 */
export function openConfirmDialog({
  label,
  message,
  confirmLabel,
  onClose,
}: ConfirmOptions): ConfirmDialog {
  const dom = document.createElement('dialog')
  dom.className = 'confirm-dialog'
  dom.setAttribute('role', 'alertdialog')
  dom.setAttribute('aria-label', label)

  const text = document.createElement('p')
  text.id = 'confirm-dialog-message'
  text.textContent = message
  dom.setAttribute('aria-describedby', text.id)

  let isOpen = true
  const close = (confirmed: boolean) => {
    if (!isOpen) return
    isOpen = false
    dom.close()
    dom.remove()
    swallowRepeatedKey()
    onClose(confirmed)
  }

  const addButton = (buttonLabel: string, confirmed: boolean) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = buttonLabel
    button.addEventListener('click', () => close(confirmed))
    buttons.append(button)
    return button
  }
  const buttons = document.createElement('div')
  addButton(confirmLabel, true).className = 'danger'
  const cancelButton = addButton('취소', false)
  dom.append(text, buttons)

  dom.addEventListener('keydown', (event) => {
    // Chrome은 초점이 창에 있어도 Ctrl+Z와 Ctrl+Y로 편집기의 글을 되돌린다.
    const isUndo = event.ctrlKey && ['KeyZ', 'KeyY'].includes(event.code)
    // 창을 띄운 키를 계속 누르고 있어도 [취소]가 눌리지 않게 한다.
    if (event.repeat || isUndo) event.preventDefault()
  })
  // Esc로 닫을 때 온다. 브라우저가 묻지 않고 닫으면 `close`만 온다.
  dom.addEventListener('cancel', () => close(false))
  dom.addEventListener('close', () => close(false))

  document.body.append(dom)
  dom.showModal()
  cancelButton.focus()

  return { cancel: () => close(false) }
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
