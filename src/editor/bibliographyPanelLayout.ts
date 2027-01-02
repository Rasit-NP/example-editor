import { MAX_PANEL_WIDTH, MIN_PANEL_WIDTH } from '../storage/bibliographyPanelChoice'

/** 본문의 폭(px). `style.css`에 있는 `#editor`의 `max-width`와 같아야 한다. */
const TEXT_WIDTH = 800
/** 패널과 창의 끝 사이, 패널과 본문 사이에 두는 거리(px). 창의 끝과의 거리는 `style.css`의 `right`와 같아야 한다. */
const GAP = 12

export interface PanelLayout {
  /** 화면에 보이는 패널의 너비(px) */
  panelWidth: number
  /** 본문을 창의 가운데에서 왼쪽으로 옮기는 거리(px) */
  textShift: number
}

/**
 * 창의 폭과 고른 너비로 패널의 너비와 본문의 자리를 정한다 (SPEC F17).
 * 본문은 패널과의 사이가 `GAP`보다 가까울 때만 필요한 만큼 옮기고, 창의 왼쪽 끝에 닿으면 멈춘다.
 * `chosenWidth`가 null이면 너비를 바꾼 적이 없는 것이다.
 */
export function layOutPanel(windowWidth: number, chosenWidth: number | null): PanelLayout {
  const panelWidth = Math.min(wantedWidth(windowWidth, chosenWidth), roomFor(windowWidth))
  const centered = Math.max((windowWidth - TEXT_WIDTH) / 2, 0)
  const besidePanel = windowWidth - GAP - panelWidth - GAP - TEXT_WIDTH
  const left = Math.max(Math.min(centered, besidePanel), 0)
  return { panelWidth, textShift: centered - left }
}

/**
 * 패널의 너비를 `width`로 바꾸려고 할 때 새로 고른 너비로 볼 값.
 * 창이 좁아서 고른 너비가 다 보이지 않을 때 더 넓히려고 하면, 달라지는 것이 없으므로 고른 너비를 그대로 둔다.
 */
export function chooseWidth(
  width: number,
  windowWidth: number,
  chosenWidth: number | null,
): number | null {
  const room = roomFor(windowWidth)
  if (width >= room && wantedWidth(windowWidth, chosenWidth) >= room) return chosenWidth
  return Math.round(Math.min(Math.max(Math.min(width, room), MIN_PANEL_WIDTH), MAX_PANEL_WIDTH))
}

/** 창이 좁지 않으면 보일 너비. 고른 적이 없으면 가운데에 있는 본문의 옆에 맞춘다. */
function wantedWidth(windowWidth: number, chosenWidth: number | null): number {
  const beside = (windowWidth - TEXT_WIDTH) / 2
  return chosenWidth ?? Math.min(Math.max(beside - 2 * GAP, 320), 400)
}

/** 창에 들어가는 가장 넓은 너비 */
function roomFor(windowWidth: number): number {
  return Math.max(windowWidth - 2 * GAP, 0)
}
