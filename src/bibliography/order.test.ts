import { expect, it } from 'vitest'
import { sortSources } from './order'
import type { Person, Source, SourceType } from './source'

/** `저자·저자 연도 제목`에서 문헌을 만든다. 외국 저자는 `성,이름`으로 쓴다. */
function sort(type: SourceType, ...lines: string[]): string[] {
  return sortSources(lines.map((line) => create(type, line))).map(({ id }) => id)
}

function create(type: SourceType, line: string): Source {
  const [names = '', year = '', title = ''] = line.split(' ')
  const authors: Person[] = names.split('·').map((text) => {
    const [name = '', given = ''] = text.split(',')
    return { name, given }
  })
  return { id: line, type, authors, ...(year !== '-' && { year }), title }
}

it('국내 문헌을 가나다순으로 먼저, 외국 문헌을 알파벳순으로 그다음에 놓는다', () => {
  const sources = [
    create('foreignBook', 'Kay,Paul 1981 A'),
    create('article', '하나 2010 가'),
    create('foreignArticle', 'Austin,J. 1962 A'),
    create('database', '국립국어원 - 사전'),
    create('translation', '촘스키 1990 가'),
    create('book', '김철수 2010 가'),
  ]
  expect(sortSources(sources).map(({ id }) => id)).toEqual([
    '국립국어원 - 사전',
    '김철수 2010 가',
    '촘스키 1990 가',
    '하나 2010 가',
    'Austin,J. 1962 A',
    'Kay,Paul 1981 A',
  ])
})

it('저자가 같으면 연도순, 연도도 같으면 제목순이다', () => {
  expect(
    sort('book', '김철수 2012 가', '김철수 2010 나', '김철수 2010 가', '김철수 998 다'),
  ).toEqual(['김철수 998 다', '김철수 2010 가', '김철수 2010 나', '김철수 2012 가'])
})

it('숫자가 아닌 연도는 뒤에, 없는 연도는 앞에 놓는다', () => {
  expect(sort('database', '가 출판예정 가', '가 2010 가', '가 - 가')).toEqual([
    '가 - 가',
    '가 2010 가',
    '가 출판예정 가',
  ])
  expect(sort('foreignBook', 'Kay forthcoming A', 'Kay 2010 A')).toEqual([
    'Kay 2010 A',
    'Kay forthcoming A',
  ])
})

it('저자가 여럿이면 첫 저자부터 견주고, 적은 쪽을 먼저 놓는다', () => {
  expect(sort('book', '김철수·이영희 2001 가', '김철수·박민수 2005 가', '김철수 2010 가')).toEqual([
    '김철수 2010 가',
    '김철수·박민수 2005 가',
    '김철수·이영희 2001 가',
  ])
})

it('외국 문헌은 성과 이름을 차례로 견주고 대소문자를 가리지 않는다', () => {
  expect(
    sort('foreignBook', 'kay,Paul 2012 A', 'Kay,paul 2010 b', 'KAY,Paul 2010 C', 'Kay,Alan 2020 A'),
  ).toEqual(['Kay,Alan 2020 A', 'Kay,paul 2010 b', 'KAY,Paul 2010 C', 'kay,Paul 2012 A'])
  expect(sort('foreignBook', 'de,A 1 A', 'Coleman,L 1 A', 'Dixon,R 1 A')).toEqual([
    'Coleman,L 1 A',
    'de,A 1 A',
    'Dixon,R 1 A',
  ])
})

it('받은 목록은 바꾸지 않는다', () => {
  const sources = [create('book', '나 1 가'), create('book', '가 1 가')]
  sortSources(sources)
  expect(sources.map(({ id }) => id)).toEqual(['나 1 가', '가 1 가'])
})
