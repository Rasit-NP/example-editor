import { openModal, type Modal } from './modalDialog'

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
  let isConfirmed = false
  const { modal, addButton } = openMessage(label, message, () => onClose(isConfirmed))
  addButton(confirmLabel, () => (isConfirmed = true)).className = 'danger'
  addButton('취소').focus()
  return { cancel: modal.close }
}

interface ChoiceOptions {
  label: string
  message: string
  /** 눈에 띄게 하고 처음부터 초점을 둘 안전한 쪽의 버튼 */
  acceptLabel: string
  rejectLabel: string
  onClose: (accepted: boolean) => void
}

/** 둘 가운데 하나를 반드시 고르게 한다. 고르지 않고 Esc로 닫으면 다시 묻는다. */
export function openChoiceDialog(options: ChoiceOptions) {
  let accepted: boolean | null = null
  const { addButton } = openMessage(options.label, options.message, () => {
    if (accepted === null) openChoiceDialog(options)
    else options.onClose(accepted)
  })
  const accept = addButton(options.acceptLabel, () => (accepted = true))
  accept.className = 'primary'
  addButton(options.rejectLabel, () => (accepted = false))
  accept.focus()
}

/** 알리기만 하는 창을 띄운다. [확인]이나 Esc로 닫는다. */
export function openNoticeDialog(label: string, message: string, onClose: () => void) {
  const { addButton } = openMessage(label, message, onClose)
  addButton('확인').focus()
}

/** 글과 버튼만 있는 창. 어느 버튼을 눌러도 닫힌다. */
function openMessage(
  label: string,
  message: string,
  onClose: () => void,
): { modal: Modal; addButton: (label: string, action?: () => void) => HTMLButtonElement } {
  const dom = document.createElement('dialog')
  dom.className = 'confirm-dialog'
  dom.setAttribute('role', 'alertdialog')
  dom.setAttribute('aria-label', label)

  const text = document.createElement('p')
  text.id = 'confirm-dialog-message'
  text.textContent = message
  dom.setAttribute('aria-describedby', text.id)
  const buttons = document.createElement('div')
  dom.append(text, buttons)

  const modal = openModal(dom, onClose)
  const addButton = (buttonLabel: string, action?: () => void) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = buttonLabel
    button.addEventListener('click', () => {
      action?.()
      modal.close()
    })
    buttons.append(button)
    return button
  }
  return { modal, addButton }
}
