const STORAGE_KEY = 'example-editor:bibliography-panel'

/** 이 PC에서 참고문헌 패널을 열어 두었는지. 연 적이 없거나 읽을 수 없으면 닫힌 것으로 본다. */
export function loadBibliographyPanelShown(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

/** 다음에 열 때도 그대로이게 참고문헌 패널을 열고 닫은 것을 남긴다. */
export function saveBibliographyPanelShown(isShown: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, String(isShown))
  } catch {
    // 브라우저가 저장을 막아도 지금 화면에서는 열고 닫을 수 있다.
  }
}
