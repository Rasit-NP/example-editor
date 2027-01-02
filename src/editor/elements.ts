import { createIcon, type IconName } from './icons'

/**
 * 폼을 보내지 않는 버튼을 만든다. `icon`을 주면 글자 앞에 아이콘을 둔다.
 * 누르는 동작을 나중에 붙이거나 버튼을 보내기 버튼으로 바꿀 것이면 `onClick`을 비운다.
 */
export function createButton(
  label: string,
  onClick?: () => void,
  icon?: IconName,
): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  if (icon) button.append(createIcon(icon))
  button.append(label)
  if (onClick) button.addEventListener('click', () => onClick())
  return button
}

/** 아이콘만 보이는 버튼을 만든다. 화면 낭독기는 `label`을 읽는다. */
export function createIconButton(label: string, icon: IconName): HTMLButtonElement {
  const button = createButton('', undefined, icon)
  button.className = 'icon-only'
  button.setAttribute('aria-label', label)
  return button
}

/** 한 줄의 글을 쓰는 칸을 만든다. 브라우저의 자동 완성과 맞춤법 검사는 끈다. */
export function createTextInput(placeholder?: string): HTMLInputElement {
  const input = document.createElement('input')
  input.type = 'text'
  input.autocomplete = 'off'
  input.spellcheck = false
  if (placeholder !== undefined) input.placeholder = placeholder
  return input
}

/** 찾기 칸에는 돋보기를, 고르는 칸에는 아래 화살표를 얹어 한 요소로 묶는다. */
export function withFieldIcon(control: HTMLInputElement | HTMLSelectElement): HTMLElement {
  const field = document.createElement('div')
  field.className = 'icon-field'
  field.append(
    control,
    createIcon(control instanceof HTMLSelectElement ? 'chevron_down' : 'search'),
  )
  return field
}
