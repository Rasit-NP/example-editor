import { describe, expect, it } from 'vitest'
import { findMissing, findNameless, isSourceList, pickValues, type SourceValues } from './source'

const kim = { name: '김철수', given: '' }

describe('칸에 쓴 값', () => {
  it('그 종류에 쓰는 칸만 남기고 공백과 빈 칸, 빈 사람을 뺀다', () => {
    const values: SourceValues = {
      authors: [{ name: ' 김철수 ', given: '숨은 이름' }, { name: ' ', given: '' }],
      editors: [{ name: '이영희', given: '' }],
      year: ' 2010 ',
      title: '제목',
      publisher: ' ',
      journal: '국어학',
    }
    expect(pickValues('book', values)).toEqual({ authors: [kim], year: '2010', title: '제목' })
  })

  it('저자, 연도, 제목이 꼭 필요하고 사전·말뭉치·웹 자료는 연도가 없어도 된다', () => {
    expect(findMissing('foreignBook', { title: ' ' })).toEqual(['authors', 'year', 'title'])
    expect(findMissing('database', {})).toEqual(['authors', 'title'])
    expect(findMissing('chapter', { authors: [kim], year: '출판 예정', title: '제목' })).toEqual([])
  })

  it('외국 저자나 엮은이의 성을 비우고 이름만 쓴 것을 찾는다', () => {
    const people = [{ name: '', given: 'Paul' }]
    expect(findNameless('foreignChapter', { authors: [kim], editors: people })).toEqual(['editors'])
    expect(findNameless('book', { authors: people })).toEqual([])
  })
})

describe('파일에서 읽은 문헌', () => {
  const book = { id: 'a', type: 'book', authors: [kim], year: '2010', title: '제목' }

  it('쓸 수 있는 문헌은 그대로 받는다', () => {
    const database = {
      id: 'b',
      type: 'database',
      authors: [kim],
      title: '제목',
      accessed: '2026-12-23',
    }
    const thesis = { ...book, type: 'thesis', degree: 'doctor' }
    expect(isSourceList([])).toBe(true)
    expect(isSourceList([book, database, thesis])).toBe(true)
  })

  it.each([
    ['목록이 아님', {}],
    ['없음', undefined],
    ['문헌이 아님', [null]],
    ['id가 없음', [{ ...book, id: undefined }]],
    ['모르는 종류', [{ ...book, type: 'talk' }]],
    ['물려받은 이름의 종류', [{ ...book, type: 'toString' }]],
    ['모르는 항목', [{ ...book, memo: '메모' }]],
    ['그 종류에 없는 칸', [{ ...book, journal: '국어학' }]],
    ['글이 아닌 값', [{ ...book, year: 2010 }]],
    ['빈 저자', [{ ...book, authors: [] }]],
    ['저자의 모양이 다름', [{ ...book, authors: ['김철수'] }]],
    ['저자에 모르는 항목', [{ ...book, authors: [{ ...kim, role: '편' }] }]],
    ['국내 저자에 나눠 쓴 이름', [{ ...book, authors: [{ name: '김', given: '철수' }] }]],
    ['제목이 없음', [{ ...book, title: '' }]],
    ['모르는 학위', [{ ...book, type: 'thesis', degree: '박사' }]],
    ['날짜가 아닌 검색일', [{ ...book, type: 'database', accessed: '어제' }]],
  ])('%s이면 받지 않는다', (_name, value) => {
    expect(isSourceList(value)).toBe(false)
  })
})
