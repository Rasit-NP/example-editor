import { describe, expect, it } from 'vitest'
import {
  isCitationStyle,
  isCitedSourceList,
  labelYears,
  resolveCitation,
  toCitableSources,
  type CitationStyle,
} from './citation'
import { formatSource, toPlainText } from './format'
import { filterSources } from './search'
import type { Source, SourceType } from './source'

/** `저자·저자 연도 제목`에서 문헌을 만든다. 외국 저자는 `성,이름`으로, 없는 연도는 `-`로 쓴다. id는 제목이다. */
function create(line: string, type?: SourceType): Source {
  const [names = '', year = '', id = ''] = line.split(' ')
  const authors = names.split('·').map((text) => {
    const [name = '', given = ''] = text.split(',')
    return { name, given }
  })
  const isForeign = /^[A-Z]/.test(names)
  return {
    id,
    type: type ?? (year === '-' ? 'database' : isForeign ? 'foreignBook' : 'book'),
    authors,
    ...(year !== '-' && { year: year.replace('_', ' ') }),
    title: id,
  }
}

const SOURCES = [
  '김철수 2010 ㄱ',
  '이영희 2015 ㄴ',
  '김철수 2012 ㄷ',
  '김철수·이영희 2010 ㄹ',
  '김철수·이영희·박민수 2010 ㅁ',
  '김철수·이영희·최지우 2010 ㅂ',
  'Coleman,Linda 1981 A',
  'Coleman,Linda·Kay,Paul 1981 B',
  'Coleman,Linda·Kay,Paul·Smith,John 1981 C',
  '국립국어원 - 사전',
  '국립국어원 - 말뭉치',
  '국립국어원 2010 웹',
  '박민수 출판_예정 ㅅ',
].map((line) => create(line))

/** `ㄱ:35`처럼 쓴 문헌과 쪽수를 인용한다. 구별하는 글자는 `listed`의 문헌끼리만 붙인다. */
function cite(items: string, style: CitationStyle, sources = SOURCES, listed?: string[]): string {
  const cited = items.split(' ').map((item) => {
    const [sourceId = '', pages = ''] = item.split(':')
    return { sourceId, pages }
  })
  const ids = new Set(listed ?? cited.map(({ sourceId }) => sourceId))
  return resolveCitation(toCitableSources(sources, ids), cited, style).text
}

describe('인용의 모양', () => {
  it.each([
    // 하나
    ['ㄱ', '김철수(2010)', '(김철수 2010)'],
    ['ㄱ:35', '김철수(2010: 35)', '(김철수 2010: 35)'],
    ['ㄱ:35-37', '김철수(2010: 35-37)', '(김철수 2010: 35-37)'],
    // 저자가 다른 여럿은 고른 순서대로 놓는다.
    ['ㄱ ㄴ', '김철수(2010), 이영희(2015)', '(김철수 2010, 이영희 2015)'],
    ['ㄴ ㄱ', '이영희(2015), 김철수(2010)', '(이영희 2015, 김철수 2010)'],
    ['ㄱ:35 ㄴ:7', '김철수(2010: 35), 이영희(2015: 7)', '(김철수 2010: 35, 이영희 2015: 7)'],
    // 저자가 같은 여럿은 처음 나온 자리에 모은다.
    ['ㄱ ㄷ', '김철수(2010, 2012)', '(김철수 2010, 2012)'],
    ['ㄷ ㄱ', '김철수(2012, 2010)', '(김철수 2012, 2010)'],
    ['ㄱ ㄴ ㄷ', '김철수(2010, 2012), 이영희(2015)', '(김철수 2010, 2012, 이영희 2015)'],
    ['ㄱ:35 ㄷ', '김철수(2010: 35, 2012)', '(김철수 2010: 35, 2012)'],
    // 국내 저자
    ['ㄹ', '김철수·이영희(2010)', '(김철수·이영희 2010)'],
    ['ㅁ', '김철수 외(2010)', '(김철수 외 2010)'],
    // 외국 저자는 성만 쓴다.
    ['A', 'Coleman(1981)', '(Coleman 1981)'],
    ['B', 'Coleman & Kay(1981)', '(Coleman & Kay 1981)'],
    ['C', 'Coleman et al.(1981)', '(Coleman et al. 1981)'],
    // 첫 저자나 보이는 글자가 같아도 저자 전체가 다르면 모으지 않는다.
    ['ㄱ ㄹ', '김철수(2010), 김철수·이영희(2010)', '(김철수 2010, 김철수·이영희 2010)'],
    ['ㅁ ㅂ', '김철수 외(2010), 김철수 외(2010)', '(김철수 외 2010, 김철수 외 2010)'],
    // 연도가 없는 자료
    ['사전', '국립국어원', '(국립국어원)'],
    ['사전:35', '국립국어원(35)', '(국립국어원: 35)'],
    ['사전 말뭉치', '국립국어원', '(국립국어원)'],
    ['사전 ㄱ 웹', '국립국어원, 국립국어원(2010), 김철수(2010)', '(국립국어원, 국립국어원 2010, 김철수 2010)'],
    // 글로 쓴 연도
    ['ㅅ', '박민수(출판 예정)', '(박민수 출판 예정)'],
    // 지워진 문헌은 빠진다.
    ['없음 ㄴ', '이영희(2015)', '(이영희 2015)'],
    ['없음', '(??)', '(??)'],
  ])('%s: %s', (items, narrative, parenthetical) => {
    expect(cite(items, 'narrative')).toBe(narrative)
    expect(cite(items, 'parenthetical')).toBe(parenthetical)
  })

  it('가리키는 문헌이 하나도 없으면 오류다', () => {
    const citable = toCitableSources(SOURCES, new Set())
    expect(resolveCitation(citable, [], 'narrative')).toEqual({ status: 'broken', text: '(??)' })
    const gone = [{ sourceId: '없음', pages: '35' }]
    expect(resolveCitation(citable, gone, 'parenthetical').status).toBe('broken')
  })
})

describe('저자와 연도가 같은 문헌의 구별', () => {
  const same = ['김철수 2010 나', '김철수 2010 가', '김철수 2012 다', '이영희 2010 라'].map((line) =>
    create(line),
  )

  it('목록에 들어갈 것 가운데 둘 이상이면 제목순으로 붙인다', () => {
    expect([...labelYears(same)]).toEqual([
      ['가', 'a'],
      ['나', 'b'],
    ])
    expect(cite('나', 'narrative', same, ['가', '나'])).toBe('김철수(2010b)')
    expect(cite('가:35 나 다', 'narrative', same)).toBe('김철수(2010a: 35, 2010b, 2012)')
    expect(cite('나 가', 'parenthetical', same)).toBe('(김철수 2010b, 2010a)')
  })

  it('하나만 목록에 들어가면 붙이지 않는다', () => {
    expect(cite('나', 'narrative', same)).toBe('김철수(2010)')
    expect(labelYears(same.slice(1)).size).toBe(0)
  })

  it('저자가 하나라도 다르거나 순서가 다르면 다른 문헌이다', () => {
    const sources = ['김철수·이영희 2010 가', '이영희·김철수 2010 나', '김철수 2010 다']
    expect(labelYears(sources.map((line) => create(line))).size).toBe(0)
    const foreign = ['Kay,Paul 1981 A', 'Kay,John 1981 B', 'Kay,Paul 1981 C']
    expect([...labelYears(foreign.map((line) => create(line))).keys()]).toEqual(['A', 'C'])
  })

  it('숫자로 끝나지 않는 연도와 없는 연도에는 붙이지 않는다', () => {
    const sources = ['김철수 출판_예정 가', '김철수 출판_예정 나', '김철수 - 다', '김철수 - 라']
    expect(labelYears(sources.map((line) => create(line))).size).toBe(0)
  })

  it('스물여섯을 넘으면 두 글자로 이어진다', () => {
    const sources = Array.from({ length: 27 }, (_, i) => create(`김철수 2010 ${i + 10}`))
    expect([...labelYears(sources).values()].slice(-2)).toEqual(['z', 'aa'])
  })

  it('참고문헌 목록에도 같은 글자가 붙고, 보이는 대로 찾을 수 있다', () => {
    const [domestic] = same
    expect(toPlainText(formatSource('book', domestic!, 'b'))).toBe('김철수(2010b), 『나』.')
    const foreign = create('Coleman,Linda 1981 T')
    expect(toPlainText(formatSource('foreignBook', foreign, 'a'))).toBe(
      'Coleman, Linda. (1981a), T.',
    )
    expect(toPlainText(formatSource('database', create('국립국어원 - 사전'), 'a'))).toBe(
      '국립국어원, 『사전』.',
    )
    const labels = labelYears(same)
    expect(filterSources(same, '김철수 2010b', labels).map(({ id }) => id)).toEqual(['나'])
    expect(filterSources(same, '2010', labels)).toHaveLength(3)
  })
})

describe('파일에서 읽은 인용의 검사', () => {
  it.each([
    [[], true],
    [[{ sourceId: 'a', pages: '' }], true],
    [[{ sourceId: 'a' }], false],
    [[{ sourceId: 'a', pages: 35 }], false],
    [[{ sourceId: 'a', pages: '', note: '' }], false],
    ['a', false],
    [null, false],
    [[null], false],
  ])('문헌 %j: %s', (value, isValid) => {
    expect(isCitedSourceList(value)).toBe(isValid)
  })

  it('모양은 둘뿐이다', () => {
    expect(['narrative', 'parenthetical'].every(isCitationStyle)).toBe(true)
    expect(['', 'other', null].some(isCitationStyle)).toBe(false)
  })
})
