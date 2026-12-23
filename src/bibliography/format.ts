import { SOURCE_TYPES, pickValues, type Person, type SourceType, type SourceValues } from './source'

/** 글자 모양이 같은 글 한 조각. 화면과 한글로 옮길 글을 모두 여기서 만든다. */
export interface TextRun {
  text: string
  italic: boolean
}

type Phrase = readonly TextRun[]

/** 뒤에 마침표를 더 붙이지 않는 글자 */
const SENTENCE_END = /[.?!]$/

/**
 * 문헌을 참고문헌 목록에 보이는 모양으로 만든다 (SPEC F17).
 * 비운 칸은 앞뒤의 문장 부호와 함께 빠진다. 쓰는 중이라 꼭 필요한 칸이 비어 있어도 된다.
 * `yearLabel`은 저자와 연도가 같은 문헌을 구별하려고 연도 뒤에 붙이는 글자다(`citation.ts`).
 */
export function formatSource(
  type: SourceType,
  allValues: SourceValues,
  yearLabel = '',
): TextRun[] {
  const picked = pickValues(type, allValues)
  const values = picked.year ? { ...picked, year: picked.year + yearLabel } : picked
  return mergeRuns(SOURCE_TYPES[type].isForeign ? formatForeign(type, values) : formatDomestic(type, values))
}

/** 글자 모양을 뺀 글 */
export function toPlainText(runs: readonly TextRun[]): string {
  return runs.map(({ text }) => text).join('')
}

function formatDomestic(type: SourceType, values: SourceValues): Phrase {
  const { year, journal, volume, society, pages, university, bookTitle, translator } = values
  const authors = joinNames(values.authors)
  const head = plain(authors + (year ? `(${year})` : ''))
  const article = wrap('「', values.title, '」')
  const book = wrap('『', values.title, '』')
  const publisher = plain(values.publisher)

  switch (type) {
    case 'article': {
      const issue = join([wrap('『', journal, '』'), plain(volume)], ' ')
      return finish(join([head, article, issue, plain(society), plain(pages)], ', '))
    }
    case 'thesis': {
      const degree = values.degree && (values.degree === 'doctor' ? '박사학위논문' : '석사학위논문')
      return finish(join([head, book, join([plain(university), plain(degree)], ' ')], ', '))
    }
    case 'chapter': {
      const editors = wrap('', joinNames(values.editors), ' 편')
      const inBook = wrap('『', bookTitle, '』')
      return finish(join([head, article, editors, inBook, publisher, plain(pages)], ', '))
    }
    case 'translation':
      return finish(join([head, wrap('', translator, ' 역'), book, publisher], ', '))
    case 'database': {
      const accessed = wrap('(검색일: ', values.accessed && formatDate(values.accessed), ')')
      return finish(join([join([head, book, plain(values.url)], ', '), accessed], ' '))
    }
    default:
      return finish(join([head, book, publisher], ', '))
  }
}

function formatForeign(type: SourceType, values: SourceValues): Phrase {
  const { year, title, journal, volume, pages, university, bookTitle } = values
  const authors = finish(plain(joinForeignNames(values.authors, true)))
  const head = join([authors, wrap('(', year, ')')], ' ')
  // 쓰는 중이라 연도가 비어 있으면 저자의 마침표 뒤에 쉼표를 붙이지 않는다.
  const headJoiner = year ? ', ' : ' '
  const publisher = join([plain(values.place), plain(values.publisher)], ': ')

  switch (type) {
    case 'foreignArticle': {
      const first = finish(join([head, plain(title)], headJoiner))
      const issue = join([italic(journal), plain(volume)], ' ')
      return join([first, finish(join([issue, plain(pages)], ', '))], ' ')
    }
    case 'foreignThesis': {
      const degree = values.degree && (values.degree === 'doctor' ? 'PhD dissertation' : 'MA thesis')
      const work = join([italic(title), plain(degree), plain(university)], ', ')
      return finish(join([head, work], headJoiner))
    }
    case 'foreignChapter': {
      const first = finish(join([head, plain(title)], headJoiner))
      const suffix = (values.editors?.length ?? 0) > 1 ? ' (eds.)' : ' (ed.)'
      const editors = wrap('', joinForeignNames(values.editors, false), suffix)
      const book = join([editors, italic(bookTitle)], ', ')
      const inBook = book.length > 0 ? [...plain('In '), ...book] : book
      return join([first, finish(join([inBook, plain(pages), publisher], ', '))], ' ')
    }
    default:
      return finish(join([head, join([italic(title), publisher], ', ')], headJoiner))
  }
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

/** `2026-12-23` → `2026. 12. 23.` */
function formatDate(date: string): string {
  return date
    .split('-')
    .map((part) => `${Number(part)}.`)
    .join(' ')
}

function plain(text: string | undefined): Phrase {
  return text ? [{ text, italic: false }] : []
}

function italic(text: string | undefined): Phrase {
  return text ? [{ text, italic: true }] : []
}

/** 글이 있을 때만 앞뒤에 문장 부호나 말을 붙인다. */
function wrap(before: string, text: string | undefined, after: string): Phrase {
  return text ? plain(before + text + after) : []
}

/** 빈 것은 빼고 잇는다. */
function join(phrases: readonly Phrase[], joiner: string): Phrase {
  return phrases
    .filter((phrase) => phrase.length > 0)
    .flatMap((phrase, index) => (index === 0 ? phrase : [...plain(joiner), ...phrase]))
}

/** 마침표로 끝낸다. 비어 있거나 이미 문장이 끝났으면 그대로 둔다. */
function finish(phrase: Phrase): Phrase {
  const last = phrase.at(-1)
  return !last || SENTENCE_END.test(last.text) ? phrase : [...phrase, ...plain('.')]
}

function mergeRuns(phrase: Phrase): TextRun[] {
  const merged: TextRun[] = []
  for (const run of phrase) {
    const last = merged.at(-1)
    if (last?.italic === run.italic) last.text += run.text
    else merged.push({ ...run })
  }
  return merged
}
