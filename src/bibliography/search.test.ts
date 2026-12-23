import { expect, it } from 'vitest'
import { filterSources } from './search'
import type { Source } from './source'

const sources: Source[] = [
  {
    id: '1',
    type: 'article',
    authors: [
      { name: '김철수', given: '' },
      { name: '이영희', given: '' },
    ],
    year: '2010',
    title: '피동문 연구',
    journal: '국어학',
  },
  {
    id: '2',
    type: 'foreignArticle',
    authors: [
      { name: 'Coleman', given: 'Linda' },
      { name: 'Kay', given: 'Paul' },
    ],
    year: '1981',
    title: 'Prototype semantics',
  },
  { id: '3', type: 'database', authors: [{ name: '국립국어원', given: '' }], title: '표준국어대사전' },
]

it.each([
  ['', ['1', '2', '3']],
  ['  ', ['1', '2', '3']],
  ['영희', ['1']],
  ['2010', ['1']],
  ['피동', ['1']],
  ['paul kay', ['2']],
  ['SEMANTICS 81', ['2']],
  ['김철수(2010)', ['1']],
  ['김철수·이영희', ['1']],
  ['김철수 1981', []],
  // 저자, 연도, 제목에서만 찾는다.
  ['국어학', []],
])('%j로 찾으면 %j가 남는다', (query, ids) => {
  expect(filterSources(sources, query).map(({ id }) => id)).toEqual(ids)
})
