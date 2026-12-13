/** 하위 예문 기호 체계: 가나다, 자음, 로마자 */
export type LabelScheme = 'syllable' | 'consonant' | 'roman'

/** 체계마다 한 글자로 쓰는 기호를 순서대로 늘어놓은 것 */
const LETTERS: Record<LabelScheme, readonly string[]> = {
  syllable: [
    ...'가나다라마바사아자차카타파하',
    ...'거너더러머버서어저처커터퍼허',
    ...'고노도로모보소오조초코토포호',
    ...'구누두루무부수우주추쿠투푸후',
    ...'그느드르므브스으즈츠크트프흐',
    ...'기니디리미비시이지치키티피히',
  ],
  consonant: [...'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ'],
  roman: [...'abcdefghijklmnopqrstuvwxyz'],
}

export const LABEL_SCHEMES = Object.keys(LETTERS) as readonly LabelScheme[]

/**
 * 예문 안에서 `order`번째(1부터) 하위 예문의 기호를 구한다.
 * 한 글자를 다 쓰면 엑셀의 열 이름처럼 두 글자, 세 글자로 이어진다.
 */
export function getLabel(scheme: LabelScheme, order: number): string {
  if (!Number.isInteger(order) || order < 1) {
    throw new RangeError(`하위 예문의 순서는 1 이상의 정수여야 합니다: ${order}`)
  }

  const letters = LETTERS[scheme]
  let label = ''
  for (let rest = order; rest > 0; rest = Math.floor((rest - 1) / letters.length)) {
    label = letters[(rest - 1) % letters.length] + label
  }
  return label
}
