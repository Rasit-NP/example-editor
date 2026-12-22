/** 글 조각 하나의 세로 자리(px) */
export interface LineBox {
  top: number
  bottom: number
}

/**
 * 글 조각들을 화면에 보이는 줄로 묶고, 위에서부터 줄마다 세로 가운데의 자리를 돌려준다.
 * 굵은 글이나 참조는 같은 줄의 글과 높이가 조금 다를 수 있으므로, 가운데가 그 줄에 걸치면 같은 줄로 본다.
 */
export function findLineCenters(boxes: Iterable<LineBox>): number[] {
  const centers: number[] = []
  let lineBottom = -Infinity
  const middle = ({ top, bottom }: LineBox) => (top + bottom) / 2
  // 여러 줄에 걸친 굵은 글은 줄마다의 자리가 두 번씩 나오는 등, 브라우저가 주는 순서는 줄의 순서와 다르다.
  for (const box of [...boxes].sort((a, b) => middle(a) - middle(b))) {
    // 편집기가 커서를 두려고 넣은 요소처럼 높이가 없는 것은 줄이 아니다.
    if (box.bottom <= box.top || middle(box) < lineBottom) continue
    lineBottom = box.bottom
    centers.push(middle(box))
  }
  return centers
}
