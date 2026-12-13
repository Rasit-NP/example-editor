import { openModal } from './modalDialog'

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

  let isConfirmed = false
  const addButton = (buttonLabel: string, confirmed: boolean) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = buttonLabel
    button.addEventListener('click', () => {
      isConfirmed = confirmed
      modal.close()
    })
    buttons.append(button)
    return button
  }
  const buttons = document.createElement('div')
  addButton(confirmLabel, true).className = 'danger'
  const cancelButton = addButton('취소', false)
  dom.append(text, buttons)

  const modal = openModal(dom, () => onClose(isConfirmed))
  cancelButton.focus()

  return { cancel: modal.close }
}
