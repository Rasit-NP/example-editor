const SHOWN_KEY = 'example-editor:bibliography-panel'
const WIDTH_KEY = 'example-editor:bibliography-panel-width'

/** 고를 수 있는 가장 좁은 너비와 가장 넓은 너비(px) */
export const MIN_PANEL_WIDTH = 280
export const MAX_PANEL_WIDTH = 560

/** 이 PC에서 참고문헌 패널을 열어 두었는지. 연 적이 없거나 읽을 수 없으면 닫힌 것으로 본다. */
export function loadBibliographyPanelShown(): boolean {
  try {
    return localStorage.getItem(SHOWN_KEY) === 'true'
  } catch {
    return false
  }
}

/** 다음에 열 때도 그대로이게 참고문헌 패널을 열고 닫은 것을 남긴다. */
export function saveBibliographyPanelShown(isShown: boolean) {
  try {
    localStorage.setItem(SHOWN_KEY, String(isShown))
  } catch {
    // 브라우저가 저장을 막아도 지금 화면에서는 열고 닫을 수 있다.
  }
}

/**
 * 이 PC에서 고른 참고문헌 패널의 너비(px). 고른 적이 없거나 읽을 수 없으면 null이고, 그때는 기본 너비를 쓴다.
 * 범위를 벗어난 값은 가장 가까운 값으로 본다.
 */
export function loadBibliographyPanelWidth(): number | null {
  try {
    const kept = localStorage.getItem(WIDTH_KEY)
    // 빈 글은 숫자로 바꾸면 0이 된다.
    const width = kept?.trim() ? Number(kept) : NaN
    if (!Number.isFinite(width)) return null
    return Math.min(Math.max(width, MIN_PANEL_WIDTH), MAX_PANEL_WIDTH)
  } catch {
    return null
  }
}

/** 다음에 열 때도 그대로이게 고른 너비를 남긴다. null이면 기본 너비로 돌아가게 기록을 지운다. */
export function saveBibliographyPanelWidth(width: number | null) {
  try {
    if (width === null) localStorage.removeItem(WIDTH_KEY)
    else localStorage.setItem(WIDTH_KEY, String(width))
  } catch {
    // 브라우저가 저장을 막아도 지금 화면에서는 너비를 바꿀 수 있다.
  }
}
