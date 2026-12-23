import { SOURCE_TYPES, type Person, type Source } from './source'

/** 대소문자는 가리지 않는다. 연도의 숫자는 크기로 견주고, `출판 예정` 같은 글은 숫자 뒤에 온다. */
const OPTIONS: Intl.CollatorOptions = { sensitivity: 'accent', numeric: true }
const domesticOrder = new Intl.Collator('ko', OPTIONS)
const foreignOrder = new Intl.Collator('en', OPTIONS)

/**
 * 참고문헌 목록의 순서로 늘어놓는다. 국내 문헌을 가나다순으로 먼저, 외국 문헌을 알파벳순으로 그다음에 놓는다.
 * 저자가 같으면 연도순, 연도도 같으면 제목순이다. 모두 같으면 받은 순서를 지킨다.
 */
export function sortSources(sources: readonly Source[]): Source[] {
  return [...sources].sort((a, b) => {
    const isForeign = SOURCE_TYPES[a.type].isForeign
    if (isForeign !== SOURCE_TYPES[b.type].isForeign) return isForeign ? 1 : -1
    const { compare } = isForeign ? foreignOrder : domesticOrder
    return (
      comparePeople(a.authors, b.authors, compare) ||
      compare(a.year ?? '', b.year ?? '') ||
      compare(a.title ?? '', b.title ?? '')
    )
  })
}

/** 첫 저자부터 차례로 견준다. 앞이 모두 같으면 저자가 적은 쪽이 먼저다. */
function comparePeople(
  a: readonly Person[] = [],
  b: readonly Person[] = [],
  compare: (a: string, b: string) => number,
): number {
  for (const [index, person] of a.entries()) {
    const other = b[index]
    if (!other) return 1
    const order = compare(person.name, other.name) || compare(person.given, other.given)
    if (order !== 0) return order
  }
  return a.length - b.length
}
