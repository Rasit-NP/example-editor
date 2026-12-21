const STORAGE_KEY = 'example-editor:line-numbers'

/** 이 PC에서 줄 번호를 켜 두었는지. 고른 적이 없거나 읽을 수 없으면 켜진 것으로 본다. */
export function loadLineNumbersShown(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'false'
  } catch {
    return true
  }
}

/** 다음에 열 때도 그대로이게 줄 번호를 켜고 끈 것을 남긴다. */
export function saveLineNumbersShown(isShown: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, String(isShown))
  } catch {
    // 브라우저가 저장을 막아도 지금 화면에서는 켜고 끌 수 있다.
  }
}
