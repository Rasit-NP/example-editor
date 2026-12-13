const STORAGE_KEY = 'example-editor:help-shown'

/**
 * 이 PC에서 도움말을 자동으로 보여 줄 차례이면, 보여 줬다고 남기고 true를 돌려준다.
 * 브라우저가 기록을 막으면 열 때마다 나오지 않도록 false다. 도움말은 버튼으로 볼 수 있다.
 */
export function claimFirstHelp(): boolean {
  try {
    if (localStorage.getItem(STORAGE_KEY) !== null) return false
    localStorage.setItem(STORAGE_KEY, 'true')
    return true
  } catch {
    return false
  }
}
