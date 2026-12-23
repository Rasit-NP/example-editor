import { describe, expect, it } from 'vitest'
import { formatSource, toPlainText } from './format'
import { formatWithoutTemplate } from './formatWithoutTemplate'
import { SOURCE_TYPES, type SourceField, type SourceType, type SourceValues } from './source'
import { DEFAULT_TEMPLATES, findTemplateProblem } from './template'

const TYPES = Object.keys(SOURCE_TYPES) as SourceType[]

const KIM = { name: '김철수', given: '' }
const KAY = { name: 'Kay', given: 'Paul' }
const LEE = { name: 'Lee', given: 'Mary' }

/** 칸마다 넣어 볼 값. 마침표를 더 붙일지, 이름을 어떻게 이을지가 달라지는 값을 함께 본다. */
const FULL: Required<SourceValues> = {
  authors: [KIM],
  editors: [KAY],
  year: '2010',
  title: '제목',
  journal: '학술지',
  volume: '57:1',
  society: '학회',
  pages: '26-44',
  degree: 'doctor',
  university: '대학교',
  bookTitle: '책',
  translator: '옮긴이',
  place: '서울',
  publisher: '출판사',
  url: 'https://example.com/?a=1',
  accessed: '2026-12-23',
}
const VARIANTS: Record<string, SourceValues> = {
  '보통의 값': FULL,
  '사람이 여럿이고 마침표나 물음표로 끝나는 값': {
    ...FULL,
    authors: [KAY, LEE, { name: 'Austin', given: 'J. L.' }],
    editors: [KAY, LEE],
    year: '출판 예정.',
    title: '무엇인가?',
    journal: 'Lang.',
    volume: '3.',
    society: '학회!',
    pages: '1.',
    degree: 'master',
    university: 'Univ.',
    bookTitle: 'Why?',
    translator: 'J.',
    place: 'D.C.',
    publisher: 'Wiley Inc.',
    url: 'a.',
  },
  '틀의 글자와 같은 글자가 든 값': {
    ...FULL,
    authors: [{ name: 'Austin', given: 'J.' }],
    editors: [{ name: '', given: 'In' }],
    title: '*{제목}*, 「(1)」 $& "a,"',
    journal: '{쪽}',
    volume: '(1), ',
    society: ': ',
    pages: '*',
    bookTitle: '*In* "책."',
    publisher: ', 출판사,',
    place: '(',
  },
}

/** 칸을 비우는 모든 경우 */
function* subsets(type: SourceType, values: SourceValues): Generator<SourceValues> {
  const { fields } = SOURCE_TYPES[type]
  for (let bits = 0; bits < 2 ** fields.length; bits++) {
    const kept = fields.filter((_field, index) => bits & (2 ** index))
    yield Object.fromEntries(kept.map((field: SourceField) => [field, values[field]]))
  }
}

/** 기울임꼴을 `*…*`로 나타낸 글 */
function format(type: SourceType, values: SourceValues, template?: string): string {
  return formatSource(type, values, '', template)
    .map(({ text, italic }) => (italic ? `*${text}*` : text))
    .join('')
}

describe('기본 틀', () => {
  it.each(TYPES)('%s: 어떤 칸을 비워도 틀이 생기기 전과 같다', (type) => {
    for (const [name, variant] of Object.entries(VARIANTS)) {
      for (const values of subsets(type, variant)) {
        for (const label of ['', 'b']) {
          const expected = formatWithoutTemplate(type, values, label)
          expect(formatSource(type, values, label), `${name} ${JSON.stringify(values)}`).toEqual(expected)
        }
      }
    }
  })

  it.each(TYPES)('%s: 그 종류의 칸을 모두 쓰고, 쓸 수 있는 틀이다', (type) => {
    expect(findTemplateProblem(type, DEFAULT_TEMPLATES[type])).toBeNull()
    expect(DEFAULT_TEMPLATES[type].match(/\{/g)).toHaveLength(SOURCE_TYPES[type].fields.length)
  })
})

describe('직접 쓴 틀', () => {
  const article = { ...FULL, authors: [KIM] }

  it('칸은 값으로, 별표로 감싼 것은 기울임꼴로 바꾸고 나머지는 그대로 둔다', () => {
    const template = '{저자} [{연도}] *{제목}* - {학술지}, 제{권과 호}호, {쪽}쪽.'
    expect(format('article', article, template)).toBe(
      '김철수 [2010] *제목* - 학술지, 제57:1호, 26-44쪽.',
    )
  })

  it('값에 든 별표와 중괄호는 그대로 보인다', () => {
    const values = { ...article, title: '*{쪽}* 연구' }
    expect(format('article', values, '{저자}, {제목}.')).toBe('김철수, *{쪽}* 연구.')
  })

  it('짝이 없는 별표는 그대로 보인다', () => {
    expect(format('article', article, '{저자}, *{제목}*, *{쪽}')).toBe('김철수, *제목*, *26-44')
  })

  it('이름이 종류에 따라 다른 칸은 짧은 이름으로도 쓰고, 띄어쓰기는 가리지 않는다', () => {
    expect(format('chapter', FULL, '{저자}, {제목}, { 책제목 }.')).toBe('김철수, 제목, 책.')
    expect(format('database', FULL, '{저자}, {제목}.')).toBe('김철수, 제목.')
  })

  it.each<[string, SourceType, string, SourceField[], string]>([
    ['괄호 속의 한 칸', 'foreignBook', '{저자}, {제목} ({출판지}: {출판사}, {연도}).', ['place'], 'Kay, Paul, 제목 (출판사, 2010).'],
    ['괄호 속의 모든 칸', 'foreignBook', '{저자}, {제목} ({출판지}: {출판사}).', ['place', 'publisher'], 'Kay, Paul, 제목.'],
    ['앞에 말이 붙은 칸', 'article', '{저자}, {제목}, vol. {권과 호}, pp. {쪽}.', ['volume'], '김철수, 제목, pp. 26-44.'],
    ['띄어 쓴 약어가 붙은 칸', 'article', '{저자}, {제목}, {학술지} vol. {권과 호}, {쪽}.', ['volume'], '김철수, 제목, 학술지, 26-44.'],
    ['뒤에 말이 붙은 칸', 'chapter', '{저자}, {제목}, {엮은이} 편, 『{책 제목}』.', ['editors'], '김철수, 제목, 『책』.'],
    ['제…호', 'article', '{저자}, {제목}, {학술지} 제{권과 호}호, {쪽}쪽.', ['volume'], '김철수, 제목, 학술지, 26-44쪽.'],
    ['쌍점이 붙은 말', 'database', '{저자}, {제목}, {주소} 검색일: {검색일}', ['accessed'], '김철수, 제목, https://example.com/?a=1'],
    ['마지막 칸의 뒤', 'article', '{저자}, {제목}, {쪽}쪽.', ['pages'], '김철수, 제목.'],
    ['칸이 없는 괄호', 'chapter', '{저자}, {제목}, {엮은이}(편), {책 제목}.', ['editors'], '김철수, 제목, 책.'],
    ['따옴표 안의 쉼표', 'foreignArticle', '{저자}. "{제목}," *{학술지}*.', ['journal'], 'Kay, Paul. "제목."'],
    ['다른 말로 여는 책', 'foreignChapter', '{저자}, {제목}. ed. by {엮은이}, *{책 제목}*.', ['editors'], 'Kay, Paul, 제목. *책*.'],
    ['In으로 여는 책', 'foreignChapter', '{저자}, {제목}. In: {엮은이}, *{책 제목}*.', ['editors'], 'Kay, Paul, 제목. In: *책*.'],
  ])('비운 칸은 딸린 말, 부호와 함께 빠진다: %s', (_name, type, template, empty, expected) => {
    const authors = SOURCE_TYPES[type].isForeign ? [KAY] : [KIM]
    const values: SourceValues = { ...FULL, authors }
    for (const field of empty) delete values[field]
    expect(findTemplateProblem(type, template)).toBeNull()
    expect(format(type, values, template)).toBe(expected)
  })

  const CUSTOM: [SourceType, string][] = [
    ['article', '{저자}. {연도}. "{제목}," *{학술지}* {권과 호} ({학회}): {쪽}.'],
    ['article', '{저자} ({연도}). {제목}. {학술지}, {권과 호}({학회}), {쪽}쪽'],
    ['chapter', '{저자}, 「{글 제목}」, {엮은이} 엮음, 《{책 제목}》({출판사}, {연도}), {쪽}쪽.'],
    ['foreignChapter', '{저자} ({연도}). {글 제목}. In {엮은이}, *{책 제목}* (pp. {쪽}). {출판지}: {출판사}.'],
    ['foreignChapter', '{저자}, "{글 제목}," in *{책 제목}*, ed. {엮은이} [{출판지}: {출판사}, {연도}], {쪽}.'],
    ['foreignThesis', '{저자}; {제목} – {학위} · {대학교} / {연도}'],
    ['database', '{저자}: {제목} <{주소}> [검색일 {검색일}] ({연도})'],
    ['translation', '{저자} 지음; {옮긴이} 옮김, {제목}, {출판사}, {연도}년.'],
  ]

  it.each(CUSTOM)('%s "%s": 어떤 칸을 비워도 빈 괄호나 겹친 부호가 남지 않는다', (type, template) => {
    expect(findTemplateProblem(type, template)).toBeNull()
    const base: SourceValues = { ...FULL, editors: [KIM], url: '주소', accessed: undefined }
    for (const values of subsets(type, base)) {
      const text = toPlainText(formatSource(type, values, '', template))
      const message = `${JSON.stringify(values)} → ${text}`
      expect(text, message).not.toMatch(/\(\s*\)|\[\s*\]|<\s*>|「\s*」|《\s*》|"\s*"|\{|\}/)
      expect(text, message).not.toMatch(/[,;:·–/.]\s*[,;:·–/]|,\s*\.|\.\s*\.|\s{2}/)
      expect(text, message).not.toMatch(/[([<「《]\s*[,;:.)]|^[\s,;:.)\]]|\s$/)
      expect(text.split(/[([<「《]/).length, message).toBe(text.split(/[)\]>」》]/).length)
    }
  })
})

describe('findTemplateProblem', () => {
  it.each<[SourceType, string, object]>([
    ['book', '{연도}, {제목}', { kind: 'missing', name: '저자' }],
    ['book', '{저자}, {연도}', { kind: 'missing', name: '제목' }],
    ['database', '{제목}', { kind: 'missing', name: '저자(기관)' }],
    ['chapter', '{저자}, {책 제목}', { kind: 'missing', name: '글 제목' }],
    ['book', '', { kind: 'missing', name: '저자' }],
    ['book', '{저자}, {제목}, {쪽}', { kind: 'unknown', name: '쪽' }],
    ['book', '{저자}, {제목}, {}', { kind: 'unknown', name: '' }],
    ['book', '{저자}, {제목}, {출판사', { kind: 'brace' }],
    ['book', '{저자}, {제목}}', { kind: 'brace' }],
  ])('%s의 틀로 "%s"는 쓸 수 없다', (type, template, problem) => {
    expect(findTemplateProblem(type, template)).toEqual(problem)
  })
})
