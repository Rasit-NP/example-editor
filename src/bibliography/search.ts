import type { Source } from './source'

/** 낱말을 나누는 글자. `김철수(2010)`이나 `김철수·이영희`처럼 보이는 대로 쳐도 찾는다. */
const SEPARATOR = /[\s,·()「」『』]+/

/**
 * 저자, 연도, 제목에 검색어의 낱말이 모두 들어 있는 문헌만 남긴다. 순서는 바꾸지 않는다.
 * `yearLabels`는 연도 뒤에 붙여 보이는 글자다. 보이는 대로 `2010a`로 쳐도 찾는다.
 */
export function filterSources(
  sources: readonly Source[],
  query: string,
  yearLabels: ReadonlyMap<string, string> = new Map(),
): Source[] {
  const words = normalize(query).split(SEPARATOR).filter((word) => word !== '')
  return sources.filter(({ id, authors = [], year = '', title = '' }) => {
    const names = authors.flatMap(({ name, given }) => [name, given])
    const text = normalize([...names, year + (yearLabels.get(id) ?? ''), title].join('\n'))
    return words.every((word) => text.includes(word))
  })
}

function normalize(text: string): string {
  return text.normalize('NFC').toLowerCase()
}
