/**
 * 화면 위에 붙어 있는 파일 줄과 도구 모음의 높이(px).
 * 좁은 창에서는 도구 모음이 두 줄이 되어 높이가 달라지므로 쓸 때마다 잰다. 높이는 `style.css`에서 정한다.
 */
export function getTopBarHeight(): number {
  return document.querySelector<HTMLElement>('#top-bar')?.offsetHeight ?? 0
}
