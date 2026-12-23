import { getLabel } from '../numbering/label'
import { BROKEN_REFERENCE_TEXT } from '../numbering/numbering'
import { sortSources } from './order'
import { SOURCE_TYPES, type Source } from './source'

/** 인용의 모양: 문장 속 `김철수(2010)`, 괄호 속 `(김철수 2010)` */
export type CitationStyle = 'narrative' | 'parenthetical'

/** 인용 하나가 가리키는 문헌 하나 */
export interface CitedSource {
  sourceId: string
  /** 쪽수. 쓴 그대로 보인다. 쓰지 않았으면 비어 있다. */
  pages: string
}

/** 인용의 글자를 만드는 데 필요한 문서의 문헌 */
export interface CitableSources {
  /** id로 찾는 문서의 모든 문헌 */
  byId: ReadonlyMap<string, Source>
  /** 저자와 연도가 같은 문헌을 구별하려고 연도 뒤에 붙이는 글자. 붙일 것이 없는 문헌은 없다. */
  yearLabels: ReadonlyMap<string, string>
}

export interface ResolvedCitation {
  /** `broken`은 가리키는 문헌이 모두 지워진 인용이다. */
  status: 'ok' | 'broken'
  text: string
}

/** `listedIds`는 참고문헌 목록에 들어갈 문헌의 id다. 구별하는 글자는 이 문헌에만 붙는다. */
export function toCitableSources(
  sources: readonly Source[],
  listedIds: ReadonlySet<string>,
): CitableSources {
  return {
    byId: new Map(sources.map((source) => [source.id, source])),
    yearLabels: labelYears(sources.filter(({ id }) => listedIds.has(id))),
  }
}

/**
 * 저자 전체와 연도가 같은 문헌이 둘 이상이면 참고문헌 목록의 순서대로 a, b, c를 붙인다.
 * 연도가 없거나 `출판 예정`처럼 숫자로 끝나지 않으면 붙이지 않는다.
 */
export function labelYears(listed: readonly Source[]): ReadonlyMap<string, string> {
  const groups = new Map<string, Source[]>()
  for (const source of sortSources(listed)) {
    if (!/\d$/.test(source.year ?? '')) continue
    const key = JSON.stringify([getAuthorsKey(source), source.year])
    const group = groups.get(key)
    if (group) group.push(source)
    else groups.set(key, [source])
  }
  const labels = new Map<string, string>()
  for (const group of groups.values()) {
    if (group.length < 2) continue
    group.forEach(({ id }, index) => labels.set(id, getLabel('roman', index + 1)))
  }
  return labels
}

/**
 * 인용이 보여 줄 글자를 구한다 (SPEC F18). 지워진 문헌은 빼고, 고른 순서대로 놓는다.
 * 저자가 모두 같은 문헌은 처음 나온 자리에 모은다. 남은 문헌이 없으면 오류로 알린다.
 */
export function resolveCitation(
  { byId, yearLabels }: CitableSources,
  cited: readonly CitedSource[],
  style: CitationStyle,
): ResolvedCitation {
  /** 저자가 같은 문헌끼리 모은 것 */
  const groups = new Map<string, { source: Source; pages: string }[]>()
  for (const { sourceId, pages } of cited) {
    const source = byId.get(sourceId)
    if (!source) continue
    const key = getAuthorsKey(source)
    const group = groups.get(key)
    if (group) group.push({ source, pages })
    else groups.set(key, [{ source, pages }])
  }
  if (groups.size === 0) return { status: 'broken', text: BROKEN_REFERENCE_TEXT }

  const isNarrative = style === 'narrative'
  const parts: string[] = []
  for (const group of groups.values()) {
    const authors = formatAuthors(group[0]!.source)
    const dated = group.filter(({ source }) => source.year)
    const years = dated.map(({ source: { id, year }, pages }) =>
      joinPages(`${year}${yearLabels.get(id) ?? ''}`, pages),
    )
    const texts = group.map(({ source, pages }) => {
      // 연도가 없는 자료는 저자 뒤에 쓸 연도가 없어서 하나씩 따로 적는다.
      if (!source.year) {
        if (!isNarrative) return joinPages(authors, pages)
        return pages ? `${authors}(${pages})` : authors
      }
      return isNarrative ? `${authors}(${years.join(', ')})` : `${authors} ${years.join(', ')}`
    })
    // 연도가 있는 것은 모두 한 덩어리이고, 연도도 쪽수도 없는 것은 글자가 같다. 하나만 남긴다.
    parts.push(...new Set(texts))
  }
  const text = parts.join(', ')
  return { status: 'ok', text: isNarrative ? text : `(${text})` }
}

function joinPages(text: string, pages: string): string {
  return pages ? `${text}: ${pages}` : text
}

/** 인용에 보이는 저자. 외국 저자는 성만 쓰고, 셋부터는 첫 저자만 쓴다. */
function formatAuthors({ type, authors = [] }: Source): string {
  const { isForeign } = SOURCE_TYPES[type]
  const names = authors.map(({ name }) => name)
  if (names.length > 2) return `${names[0]} ${isForeign ? 'et al.' : '외'}`
  return names.join(isForeign ? ' & ' : '·')
}

/** 저자 전체가 같은 문헌끼리만 같은 글 */
function getAuthorsKey({ authors = [] }: Source): string {
  return JSON.stringify(authors.map(({ name, given }) => [name, given])).normalize('NFC')
}

/** 파일에서 읽은 값이 그대로 담을 수 있는 인용의 문헌 목록인지 본다. */
export function isCitedSourceList(value: unknown): value is readonly CitedSource[] {
  return (
    Array.isArray(value) &&
    value.every((cited: unknown) => {
      if (typeof cited !== 'object' || cited === null) return false
      const { sourceId, pages, ...rest } = cited as Record<string, unknown>
      return (
        typeof sourceId === 'string' &&
        typeof pages === 'string' &&
        Object.keys(rest).length === 0
      )
    })
  )
}

export function isCitationStyle(value: unknown): value is CitationStyle {
  return value === 'narrative' || value === 'parenthetical'
}
