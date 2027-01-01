/**
 * 폼을 보내지 않는 버튼을 만든다.
 * 누르는 동작을 나중에 붙이거나 버튼을 보내기 버튼으로 바꿀 것이면 `onClick`을 비운다.
 */
export function createButton(label: string, onClick?: () => void): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = label
  if (onClick) button.addEventListener('click', () => onClick())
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
