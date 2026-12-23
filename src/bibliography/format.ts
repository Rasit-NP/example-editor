import { SOURCE_TYPES, pickValues, type Person, type SourceType, type SourceValues } from './source'
import { applyTemplate, DEFAULT_TEMPLATES } from './template'

/** 글자 모양이 같은 글 한 조각. 화면과 한글로 옮길 글을 모두 여기서 만든다. */
export interface TextRun {
  text: string
  italic: boolean
}

/**
 * 문헌을 참고문헌 목록에 보이는 모양으로 만든다 (SPEC F17). 모양은 종류마다의 틀이 정한다(`template.ts`).
 * 비운 칸은 앞뒤의 문장 부호와 함께 빠진다. 쓰는 중이라 꼭 필요한 칸이 비어 있어도 된다.
 * `yearLabel`은 저자와 연도가 같은 문헌을 구별하려고 연도 뒤에 붙이는 글자다(`citation.ts`).
 */
export function formatSource(
  type: SourceType,
  allValues: SourceValues,
  yearLabel = '',
  template = DEFAULT_TEMPLATES[type],
): TextRun[] {
  const { authors, editors, year, degree, accessed, ...rest } = pickValues(type, allValues)
  const { isForeign } = SOURCE_TYPES[type]
  return applyTemplate(type, template, {
    ...rest,
    authors: isForeign ? joinForeignNames(authors, true) : joinNames(authors),
    editors: isForeign ? formatForeignEditors(editors) : joinNames(editors),
    year: year && year + yearLabel,
    degree: degree && DEGREE_TEXTS[degree]?.[isForeign ? 'foreign' : 'domestic'],
    accessed: accessed && formatDate(accessed),
  })
}

/** 글자 모양을 뺀 글 */
export function toPlainText(runs: readonly TextRun[]): string {
  return runs.map(({ text }) => text).join('')
}

const DEGREE_TEXTS: Readonly<Record<string, { domestic: string; foreign: string }>> = {
  doctor: { domestic: '박사학위논문', foreign: 'PhD dissertation' },
  master: { domestic: '석사학위논문', foreign: 'MA thesis' },
}

/** 국내 저자와 엮은이: `김철수·이영희·박민수` */
function joinNames(people: readonly Person[] = []): string {
  return people.map(({ name }) => name).join('·')
}

/**
 * 외국 저자와 엮은이: `Linda Coleman, Paul Kay and John Smith`
 * 목록에서 찾는 저자는 첫 사람만 `Coleman, Linda`처럼 성을 앞에 둔다.
 */
function joinForeignNames(people: readonly Person[] = [], isInverted: boolean): string {
  const names = people.map(({ name, given }, index) => {
    const parts = isInverted && index === 0 ? [name, given] : [given, name]
    return parts.filter((part) => part !== '').join(isInverted && index === 0 ? ', ' : ' ')
  })
  if (names.length < 2) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

/** `Paul Kay (ed.)`. 여럿이면 `(eds.)`를 붙인다. */
function formatForeignEditors(people: readonly Person[] = []): string {
  if (people.length === 0) return ''
  return `${joinForeignNames(people, false)} ${people.length > 1 ? '(eds.)' : '(ed.)'}`
}

/** `2026-12-23` → `2026. 12. 23.` */
function formatDate(date: string): string {
  return date
    .split('-')
    .map((part) => `${Number(part)}.`)
    .join(' ')
}
