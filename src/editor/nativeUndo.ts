/** 실행 취소나 다시 실행의 단축키인지 본다. 한글 입력 상태에서는 `key`가 달라지므로 자판의 위치로 본다. */
export function isUndoOrRedo({ code, ctrlKey, altKey, metaKey }: KeyboardEvent): boolean {
  return ctrlKey && !altKey && !metaKey && (code === 'KeyZ' || code === 'KeyY')
}

/**
 * Chrome은 초점이 입력 칸에 있어도 실행 취소로 본문의 글을 되돌린다. `element` 안의 칸에서는 막는다.
 * 오른쪽 단추 메뉴로 할 때도 막는다. 단축키는 `isUndoOrRedo`로 따로 막는다.
 */
export function blockNativeUndo(element: HTMLElement) {
  element.addEventListener('beforeinput', (event) => {
    if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
      event.preventDefault()
    }
  })
}
