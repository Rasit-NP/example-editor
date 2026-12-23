import { describe, expect, it } from 'vitest'
import {
  resolveCitation,
  toCitableSources,
  type CitationStyle,
  type CitedSource,
} from './citation'
import {
  DEFAULT_BIBLIOGRAPHY_SETTINGS,
  getTemplate,
  isSameBibliographySettings,
  parseBibliographySettings,
  withTemplate,
  type CitationSettings,
} from './settings'
import type { Source, SourceType } from './source'
import { DEFAULT_TEMPLATES } from './template'

const { citation } = DEFAULT_BIBLIOGRAPHY_SETTINGS

function source(id: string, names: string, year?: string, more: Partial<Source> = {}): Source {
  const authors = names.split(' ').map((name) => ({ name, given: '' }))
  return { id, type: 'book' as SourceType, authors, title: id, ...(year && { year }), ...more }
}

describe('저장해 둔 설정 읽기', () => {
  it('없으면 기본값이고, 일부만 있으면 나머지만 기본값이다', () => {
    expect(parseBibliographySettings({})).toEqual(DEFAULT_BIBLIOGRAPHY_SETTINGS)
    expect(
      parseBibliographySettings({
        citation: { sourceJoiner: '; ' },
        sourceTemplates: { book: '{저자}. {제목}.' },
      }),
    ).toEqual({
      citation: { ...citation, sourceJoiner: '; ' },
      sourceTemplates: { book: '{저자}. {제목}.' },
    })
  })

  it.each([
    ['인용이 객체가 아니면', { citation: 1 }],
    ['인용이 null이면', { citation: null }],
    ['넣을 글이 비었으면', { citation: { pagesJoiner: '' } }],
    ['줄이는 말이 공백이면', { citation: { foreignOthers: ' ' } }],
    ['글이 아니면', { citation: { sourceJoiner: 3 } }],
    ['틀이 배열이면', { sourceTemplates: [] }],
    ['틀에 제목이 없으면', { sourceTemplates: { book: '{저자}' } }],
    ['틀에 없는 칸이 있으면', { sourceTemplates: { book: '{저자}{제목}{학술지}' } }],
  ])('%s null이다', (_name, value) => {
    expect(parseBibliographySettings(value)).toBeNull()
  })
})

describe('종류마다의 틀', () => {
  it('기본 틀로 되돌리면 직접 쓴 틀이 남지 않는다', () => {
    const changed = withTemplate(DEFAULT_BIBLIOGRAPHY_SETTINGS, 'book', '{저자}. {제목}.')
    expect(getTemplate(changed, 'book')).toBe('{저자}. {제목}.')
    expect(getTemplate(changed, 'article')).toBe(DEFAULT_TEMPLATES.article)
    expect(isSameBibliographySettings(changed, DEFAULT_BIBLIOGRAPHY_SETTINGS)).toBe(false)
    const restored = withTemplate(changed, 'book', DEFAULT_TEMPLATES.book)
    expect(restored).toEqual(DEFAULT_BIBLIOGRAPHY_SETTINGS)
    expect(isSameBibliographySettings(restored, DEFAULT_BIBLIOGRAPHY_SETTINGS)).toBe(true)
  })
})

describe('인용의 모양을 바꾸는 설정', () => {
  const sources = [
    source('k', '김철수', '2010'),
    source('k2', '김철수', '2012'),
    source('l', '이영희', '2015'),
    source('two', '김철수 이영희', '2010'),
    source('three', '김철수 이영희 박민수', '2010'),
    source('en2', 'Coleman Kay', '1981', { type: 'foreignBook' }),
    source('en3', 'Coleman Kay Smith', '1981', { type: 'foreignBook' }),
    source('none', '국립국어원'),
  ]

  function cite(change: Partial<CitationSettings>, style: CitationStyle, ...ids: string[]) {
    const cited = ids.map((text): CitedSource => {
      const [sourceId = '', pages = ''] = text.split(':')
      return { sourceId, pages }
    })
    const settings = { ...DEFAULT_BIBLIOGRAPHY_SETTINGS, citation: { ...citation, ...change } }
    return resolveCitation(toCitableSources(sources, new Set(), settings), cited, style).text
  }

  it('저자와 연도 사이, 여러 문헌 사이는 괄호 속 인용에만 쓴다', () => {
    const change = { authorYearJoiner: ', ', sourceJoiner: '; ' }
    expect(cite(change, 'parenthetical', 'k', 'l')).toBe('(김철수, 2010; 이영희, 2015)')
    expect(cite(change, 'parenthetical', 'k', 'k2')).toBe('(김철수, 2010, 2012)')
    expect(cite(change, 'parenthetical', 'none', 'l')).toBe('(국립국어원; 이영희, 2015)')
    expect(cite(change, 'narrative', 'k', 'k2', 'l')).toBe('김철수(2010, 2012), 이영희(2015)')
  })

  it('쪽수 앞의 글은 두 모양에 모두 쓴다', () => {
    const change = { pagesJoiner: ', ' }
    expect(cite(change, 'narrative', 'k:35')).toBe('김철수(2010, 35)')
    expect(cite(change, 'parenthetical', 'k:35', 'none:3')).toBe('(김철수 2010, 35, 국립국어원, 3)')
  })

  it('국내 저자와 외국 저자를 따로 잇고 줄인다. 줄이는 말은 늘 한 칸 띄운다', () => {
    const change = {
      domesticAuthorJoiner: ', ',
      domesticOthers: '등',
      foreignAuthorJoiner: ' and ',
      foreignOthers: ' 외 ',
    }
    expect(cite(change, 'narrative', 'two')).toBe('김철수, 이영희(2010)')
    expect(cite(change, 'narrative', 'three')).toBe('김철수 등(2010)')
    expect(cite(change, 'narrative', 'en2')).toBe('Coleman and Kay(1981)')
    expect(cite(change, 'parenthetical', 'en3')).toBe('(Coleman 외 1981)')
  })
})

describe('목록에 들어갈 문헌', () => {
  const sources = [
    source('c', '이영희', '2015'),
    source('b', '김철수', '2010'),
    source('a', '김철수', '2010'),
    source('dic', '국립국어원', '2020', { type: 'database' }),
  ]
  const listed = (cited: string[], all: readonly Source[] = sources) => {
    const { listed, yearLabels } = toCitableSources(all, new Set(cited))
    return listed.map(({ id }) => id + (yearLabels.get(id) ?? ''))
  }

  it('인용한 문헌과 사전·말뭉치·웹 자료를 목록의 순서대로 담는다', () => {
    expect(listed([])).toEqual(['dic'])
    expect(listed(['c', 'b'])).toEqual(['dic', 'b', 'c'])
    // 지워진 문헌을 가리키는 인용은 목록과 상관없다.
    expect(listed(['없음'])).toEqual(['dic'])
  })

  it('직접 표시한 문헌도 담고, 구별하는 글자는 담는 문헌 전체로 정한다', () => {
    expect(listed(['b'])).toEqual(['dic', 'b'])
    const marked = sources.map((one) => (one.id === 'a' ? { ...one, alwaysListed: true as const } : one))
    expect(listed(['b'], marked)).toEqual(['dic', 'aa', 'bb'])
  })
})
