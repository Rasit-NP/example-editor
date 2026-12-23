/** 저자나 엮은이 한 사람. 기관이면 `name`만 쓴다. */
export interface Person {
  /** 국내 문헌은 이름 전체, 외국 문헌은 성 */
  name: string
  /** 외국 문헌에서 성을 뺀 이름. 국내 문헌에서는 늘 비어 있다. */
  given: string
}

/** 글 한 줄로 쓰는 칸 */
export type TextField =
  | 'year'
  | 'title'
  | 'journal'
  | 'volume'
  | 'society'
  | 'pages'
  | 'degree'
  | 'university'
  | 'bookTitle'
  | 'translator'
  | 'place'
  | 'publisher'
  | 'url'
  /** 검색일. `2026-12-23`처럼 쓴다. */
  | 'accessed'

/** 여러 사람을 쓰는 칸 */
export type PeopleField = 'authors' | 'editors'

export type SourceField = TextField | PeopleField

export type SourceType =
  | 'book'
  | 'article'
  | 'thesis'
  | 'chapter'
  | 'translation'
  | 'database'
  | 'foreignBook'
  | 'foreignArticle'
  | 'foreignThesis'
  | 'foreignChapter'

/** 칸에 쓴 값. 비운 칸은 없는 것과 같다. */
export type SourceValues = Partial<Record<TextField, string> & Record<PeopleField, readonly Person[]>>

/**
 * 참고문헌의 문헌 하나. 칸에 쓴 값만 담고, 목록에 보이는 글은 그때그때 만든다(`format.ts`).
 * 한 번 만든 문헌은 바꾸지 않고, 고칠 때 새로 만든다.
 */
export interface Source extends SourceValues {
  /** 바뀌지 않는 고유 id */
  id: string
  type: SourceType
  /** 본문에 인용하지 않아도 참고문헌 목록에 넣기로 표시했는지. 표시하지 않았으면 없다. */
  alwaysListed?: true
}

interface SourceTypeInfo {
  name: string
  isForeign: boolean
  /** 이 종류에 쓰는 칸. 화면에 보이는 순서다. */
  fields: readonly SourceField[]
}

export const SOURCE_TYPES: Readonly<Record<SourceType, SourceTypeInfo>> = {
  book: {
    name: '책',
    isForeign: false,
    fields: ['authors', 'year', 'title', 'publisher'],
  },
  article: {
    name: '학술지 논문',
    isForeign: false,
    fields: ['authors', 'year', 'title', 'journal', 'volume', 'society', 'pages'],
  },
  thesis: {
    name: '학위논문',
    isForeign: false,
    fields: ['authors', 'year', 'title', 'university', 'degree'],
  },
  chapter: {
    name: '책 속의 글',
    isForeign: false,
    fields: ['authors', 'year', 'title', 'editors', 'bookTitle', 'publisher', 'pages'],
  },
  translation: {
    name: '번역서',
    isForeign: false,
    fields: ['authors', 'year', 'translator', 'title', 'publisher'],
  },
  database: {
    name: '사전·말뭉치·웹 자료',
    isForeign: false,
    fields: ['authors', 'year', 'title', 'url', 'accessed'],
  },
  foreignBook: {
    name: '책',
    isForeign: true,
    fields: ['authors', 'year', 'title', 'place', 'publisher'],
  },
  foreignArticle: {
    name: '학술지 논문',
    isForeign: true,
    fields: ['authors', 'year', 'title', 'journal', 'volume', 'pages'],
  },
  foreignThesis: {
    name: '학위논문',
    isForeign: true,
    fields: ['authors', 'year', 'title', 'degree', 'university'],
  },
  foreignChapter: {
    name: '책 속의 글',
    isForeign: true,
    fields: ['authors', 'year', 'title', 'editors', 'bookTitle', 'pages', 'place', 'publisher'],
  },
}

const FIELD_NAMES: Readonly<Record<SourceField, string>> = {
  authors: '저자',
  year: '연도',
  title: '제목',
  journal: '학술지',
  volume: '권과 호',
  society: '학회',
  pages: '쪽',
  degree: '학위',
  university: '대학교',
  editors: '엮은이',
  bookTitle: '책 제목',
  translator: '옮긴이',
  place: '출판지',
  publisher: '출판사',
  url: '주소',
  accessed: '검색일',
}

/** 학위논문의 학위 */
export const DEGREES = ['doctor', 'master'] as const

export function isPeopleField(field: SourceField): field is PeopleField {
  return field === 'authors' || field === 'editors'
}

/** 화면에 보이는 칸의 이름. 종류에 따라 다른 칸이 있다. */
export function getFieldName(type: SourceType, field: SourceField): string {
  if (field === 'authors' && type === 'database') return '저자(기관)'
  const isInBook = type === 'chapter' || type === 'foreignChapter'
  if (field === 'title' && isInBook) return '글 제목'
  return FIELD_NAMES[field]
}

/** 비워 둘 수 없는 칸인지 본다. 사전·말뭉치·웹 자료는 연도가 없을 수 있다. */
export function isRequired(type: SourceType, field: SourceField): boolean {
  return field === 'authors' || field === 'title' || (field === 'year' && type !== 'database')
}

/**
 * 칸에 쓴 값에서 그 종류에 쓰는 칸만 남기고 앞뒤의 공백과 빈 칸을 뺀다.
 * 다른 종류의 칸에 쓴 값도 받을 수 있다.
 */
export function pickValues(type: SourceType, values: SourceValues): SourceValues {
  const { fields, isForeign } = SOURCE_TYPES[type]
  const picked: SourceValues = {}
  for (const field of fields) {
    if (isPeopleField(field)) {
      const people = (values[field] ?? [])
        .map(({ name, given }) => ({ name: name.trim(), given: isForeign ? given.trim() : '' }))
        .filter(({ name, given }) => name !== '' || given !== '')
      if (people.length > 0) picked[field] = people
    } else {
      const text = values[field]?.trim()
      if (text) picked[field] = text
    }
  }
  return picked
}

/** 꼭 필요한데 비어 있는 칸 */
export function findMissing(type: SourceType, values: SourceValues): SourceField[] {
  const picked = pickValues(type, values)
  return SOURCE_TYPES[type].fields.filter((field) => isRequired(type, field) && !picked[field])
}

/** 이름만 쓰고 성을 비운 사람이 있는 칸. 성이 없으면 목록에서 놓을 자리를 정할 수 없다. */
export function findNameless(type: SourceType, values: SourceValues): PeopleField[] {
  const picked = pickValues(type, values)
  return SOURCE_TYPES[type].fields
    .filter(isPeopleField)
    .filter((field) => picked[field]?.some(({ name }) => name === ''))
}

/**
 * 파일에서 읽은 값이 그대로 담을 수 있는 문헌의 목록인지 본다.
 * 모르는 항목이 하나라도 있으면 아니다. id가 겹치는지는 보지 않는다.
 */
export function isSourceList(value: unknown): value is readonly Source[] {
  return Array.isArray(value) && value.every(isSource)
}

function isSource(value: unknown): value is Source {
  if (typeof value !== 'object' || value === null) return false
  const { id, type, alwaysListed, ...values } = value as Record<string, unknown>
  if (typeof id !== 'string' || typeof type !== 'string') return false
  if (!Object.hasOwn(SOURCE_TYPES, type)) return false
  if (alwaysListed !== undefined && alwaysListed !== true) return false
  const { fields, isForeign } = SOURCE_TYPES[type as SourceType]
  const isValid = Object.entries(values).every(([key, content]) => {
    const field = fields.find((name) => name === key)
    if (!field) return false
    if (isPeopleField(field)) return isPeople(content, isForeign)
    if (field === 'degree') return DEGREES.some((degree) => degree === content)
    if (field === 'accessed') return typeof content === 'string' && isDate(content)
    return typeof content === 'string'
  })
  return isValid && findMissing(type as SourceType, values as SourceValues).length === 0
}

function isPeople(value: unknown, isForeign: boolean): boolean {
  return (
    Array.isArray(value) &&
    value.every((person: unknown) => {
      if (typeof person !== 'object' || person === null) return false
      const { name, given, ...rest } = person as Record<string, unknown>
      return (
        typeof name === 'string' &&
        typeof given === 'string' &&
        (isForeign || given === '') &&
        Object.keys(rest).length === 0
      )
    })
  )
}

function isDate(text: string): boolean {
  return /^\d{4,}-\d{2}-\d{2}$/.test(text)
}
