import { describe, expect, it } from 'vitest'
import { formatSource } from './format'
import { SOURCE_TYPES, type Person, type SourceType, type SourceValues } from './source'

/** 기울임꼴을 `*…*`로 나타낸 글 */
function format(type: SourceType, values: SourceValues): string {
  return formatSource(type, values)
    .map(({ text, italic }) => (italic ? `*${text}*` : text))
    .join('')
}

/** `김철수` 또는 `Coleman, Linda` */
function people(...names: string[]): Person[] {
  return names.map((text) => {
    const [name = '', given = ''] = text.split(', ')
    return { name, given }
  })
}

describe('모든 칸을 채운 문헌', () => {
  it.each<[SourceType, SourceValues, string]>([
    [
      'article',
      {
        authors: people('김민국'),
        year: '2017',
        title: '제목',
        journal: '국어학',
        volume: '81',
        society: '국어학회',
        pages: '145-189',
      },
      '김민국(2017), 「제목」, 『국어학』 81, 국어학회, 145-189.',
    ],
    [
      'thesis',
      {
        authors: people('고은숙'),
        year: '2008',
        title: '제목',
        university: '고려대학교',
        degree: 'doctor',
      },
      '고은숙(2008), 『제목』, 고려대학교 박사학위논문.',
    ],
    [
      'thesis',
      {
        authors: people('고은숙'),
        year: '2002',
        title: '제목',
        university: '고려대학교',
        degree: 'master',
      },
      '고은숙(2002), 『제목』, 고려대학교 석사학위논문.',
    ],
    [
      'book',
      { authors: people('김철수'), year: '2010', title: '제목', publisher: '출판사' },
      '김철수(2010), 『제목』, 출판사.',
    ],
    [
      'chapter',
      {
        authors: people('김철수'),
        year: '2010',
        title: '글 제목',
        editors: people('이영희'),
        bookTitle: '책 제목',
        publisher: '출판사',
        pages: '10-35',
      },
      '김철수(2010), 「글 제목」, 이영희 편, 『책 제목』, 출판사, 10-35.',
    ],
    [
      'translation',
      {
        authors: people('저자'),
        year: '2010',
        translator: '옮긴이',
        title: '제목',
        publisher: '출판사',
      },
      '저자(2010), 옮긴이 역, 『제목』, 출판사.',
    ],
    [
      'database',
      {
        authors: people('국립국어원'),
        title: '표준국어대사전',
        url: 'https://stdict.korean.go.kr',
        accessed: '2026-12-23',
      },
      '국립국어원, 『표준국어대사전』, https://stdict.korean.go.kr (검색일: 2026. 12. 23.).',
    ],
    [
      'database',
      {
        authors: people('국립국어원'),
        year: '2010',
        title: '표준국어대사전',
        url: '주소',
        accessed: '2026-01-05',
      },
      '국립국어원(2010), 『표준국어대사전』, 주소 (검색일: 2026. 1. 5.).',
    ],
    [
      'foreignBook',
      {
        authors: people('Claridge, Claudia'),
        year: '2011',
        title: '제목',
        place: 'Cambridge',
        publisher: 'Cambridge University Press',
      },
      'Claridge, Claudia. (2011), *제목*, Cambridge: Cambridge University Press.',
    ],
    [
      'foreignArticle',
      {
        authors: people('Coleman, Linda', 'Kay, Paul'),
        year: '1981',
        title: '제목',
        journal: 'Language',
        volume: '57:1',
        pages: '26-44',
      },
      'Coleman, Linda and Paul Kay. (1981), 제목. *Language* 57:1, 26-44.',
    ],
    [
      'foreignThesis',
      {
        authors: people('Kay, Paul'),
        year: '2010',
        title: '제목',
        degree: 'doctor',
        university: 'Harvard University',
      },
      'Kay, Paul. (2010), *제목*, PhD dissertation, Harvard University.',
    ],
    [
      'foreignThesis',
      {
        authors: people('Kay, Paul'),
        year: '2010',
        title: '제목',
        degree: 'master',
        university: 'Harvard University',
      },
      'Kay, Paul. (2010), *제목*, MA thesis, Harvard University.',
    ],
    [
      'foreignChapter',
      {
        authors: people('Coleman, Linda'),
        year: '2010',
        title: '글 제목',
        editors: people('Kay, Paul'),
        bookTitle: '책 제목',
        pages: '10-35',
        place: 'Oxford',
        publisher: 'Oxford University Press',
      },
      'Coleman, Linda. (2010), 글 제목. In Paul Kay (ed.), *책 제목*, 10-35, Oxford: Oxford University Press.',
    ],
  ])('%s: %o', (type, values, expected) => {
    // 빠뜨린 칸이 없는지도 본다. 사전·말뭉치·웹 자료의 연도만 비워 둘 수 있다.
    const empty = SOURCE_TYPES[type].fields.filter((field) => !values[field])
    expect(type === 'database' ? empty.filter((field) => field !== 'year') : empty).toEqual([])
    expect(format(type, values)).toBe(expected)
  })
})

describe('꼭 필요한 칸만 채운 문헌', () => {
  const domestic = { authors: people('김철수'), year: '2010', title: '제목' }
  const foreign = { authors: people('Kay, Paul'), year: '2010', title: 'Title' }

  it.each<[SourceType, SourceValues, string]>([
    ['book', domestic, '김철수(2010), 『제목』.'],
    ['article', domestic, '김철수(2010), 「제목」.'],
    ['thesis', domestic, '김철수(2010), 『제목』.'],
    ['chapter', domestic, '김철수(2010), 「제목」.'],
    ['translation', domestic, '김철수(2010), 『제목』.'],
    ['database', { authors: people('국립국어원'), title: '제목' }, '국립국어원, 『제목』.'],
    ['foreignBook', foreign, 'Kay, Paul. (2010), *Title*.'],
    ['foreignArticle', foreign, 'Kay, Paul. (2010), Title.'],
    ['foreignThesis', foreign, 'Kay, Paul. (2010), *Title*.'],
    ['foreignChapter', foreign, 'Kay, Paul. (2010), Title.'],
  ])('%s', (type, values, expected) => {
    expect(format(type, values)).toBe(expected)
  })
})

describe('일부만 비운 문헌', () => {
  const domestic = { authors: people('김철수'), year: '2010', title: '제목' }
  const foreign = { authors: people('Kay, Paul'), year: '2010', title: 'Title' }

  it.each<[string, SourceType, SourceValues, string]>([
    [
      '권과 호',
      'article',
      { ...domestic, journal: '국어학', pages: '1-2' },
      '김철수(2010), 「제목」, 『국어학』, 1-2.',
    ],
    [
      '학위',
      'thesis',
      { ...domestic, university: '고려대학교' },
      '김철수(2010), 『제목』, 고려대학교.',
    ],
    ['대학교', 'thesis', { ...domestic, degree: 'master' }, '김철수(2010), 『제목』, 석사학위논문.'],
    [
      '엮은이',
      'chapter',
      { ...domestic, bookTitle: '책', pages: '1-2' },
      '김철수(2010), 「제목」, 『책』, 1-2.',
    ],
    [
      '옮긴이',
      'translation',
      { ...domestic, publisher: '출판사' },
      '김철수(2010), 『제목』, 출판사.',
    ],
    [
      '주소',
      'database',
      { ...domestic, accessed: '2026-12-23' },
      '김철수(2010), 『제목』 (검색일: 2026. 12. 23.).',
    ],
    ['검색일', 'database', { ...domestic, url: '주소' }, '김철수(2010), 『제목』, 주소.'],
    ['출판지', 'foreignBook', { ...foreign, publisher: 'MIT' }, 'Kay, Paul. (2010), *Title*, MIT.'],
    [
      '출판사',
      'foreignBook',
      { ...foreign, place: 'Oxford' },
      'Kay, Paul. (2010), *Title*, Oxford.',
    ],
    [
      '학술지',
      'foreignArticle',
      { ...foreign, pages: '1-2' },
      'Kay, Paul. (2010), Title. 1-2.',
    ],
    [
      '엮은이',
      'foreignChapter',
      { ...foreign, bookTitle: 'Book' },
      'Kay, Paul. (2010), Title. In *Book*.',
    ],
    [
      '책 제목',
      'foreignChapter',
      { ...foreign, editors: people('Smith, John'), pages: '1-2' },
      'Kay, Paul. (2010), Title. In John Smith (ed.), 1-2.',
    ],
    [
      '엮은이와 책 제목',
      'foreignChapter',
      { ...foreign, pages: '1-2', publisher: 'MIT' },
      'Kay, Paul. (2010), Title. 1-2, MIT.',
    ],
  ])('%s이 빈 %s', (_name, type, values, expected) => {
    expect(format(type, values)).toBe(expected)
  })

  it('공백만 쓴 칸은 비운 것으로 보고, 앞뒤의 공백은 뺀다', () => {
    const values = { ...domestic, title: ' 제목 ', journal: ' ', volume: ' 57:1 ' }
    expect(format('article', values)).toBe('김철수(2010), 「제목」, 57:1.')
  })

  it('다른 종류의 칸에 쓴 값은 나오지 않는다', () => {
    expect(format('book', { ...domestic, journal: '국어학' })).toBe('김철수(2010), 『제목』.')
    expect(format('book', { ...domestic, authors: people('Kay, Paul') })).toBe('Kay(2010), 『제목』.')
  })
})

describe('저자와 엮은이', () => {
  const rest = { year: '2010', title: '제목' }

  it.each([
    [people('김철수'), '김철수(2010), 『제목』.'],
    [people('김철수', '이영희'), '김철수·이영희(2010), 『제목』.'],
    [people('김철수', '이영희', '박민수'), '김철수·이영희·박민수(2010), 『제목』.'],
  ])('국내 저자를 모두 적는다: %o', (authors, expected) => {
    expect(format('book', { ...rest, authors })).toBe(expected)
  })

  it.each([
    [people('Coleman, Linda'), 'Coleman, Linda. (2010), *제목*.'],
    [people('Coleman, Linda', 'Kay, Paul'), 'Coleman, Linda and Paul Kay. (2010), *제목*.'],
    [
      people('Coleman, Linda', 'Kay, Paul', 'Smith, John'),
      'Coleman, Linda, Paul Kay and John Smith. (2010), *제목*.',
    ],
  ])('외국 저자는 첫 사람만 성을 앞에 둔다: %o', (authors, expected) => {
    expect(format('foreignBook', { ...rest, authors })).toBe(expected)
  })

  it('외국 기관은 성 칸만 써도 된다', () => {
    expect(format('foreignBook', { ...rest, authors: people('UNESCO') })).toBe(
      'UNESCO. (2010), *제목*.',
    )
  })

  it('국내 엮은이가 여럿이면 가운뎃점으로 잇는다', () => {
    const values = { ...rest, authors: people('김철수'), editors: people('이영희', '박민수') }
    expect(format('chapter', values)).toBe('김철수(2010), 「제목」, 이영희·박민수 편.')
  })

  it.each([
    [people('Kay, Paul'), 'Paul Kay (ed.)'],
    [people('Kay, Paul', 'Smith, John'), 'Paul Kay and John Smith (eds.)'],
    [
      people('Kay, Paul', 'Smith, John', 'Lee, Mary'),
      'Paul Kay, John Smith and Mary Lee (eds.)',
    ],
  ])('외국 엮은이는 첫 사람도 이름을 앞에 쓴다: %o', (editors, expected) => {
    const values = { ...rest, authors: people('Coleman, Linda'), editors, bookTitle: 'Book' }
    expect(format('foreignChapter', values)).toBe(
      `Coleman, Linda. (2010), 제목. In ${expected}, *Book*.`,
    )
  })
})

describe('마침표', () => {
  const rest = { year: '2010', journal: 'Language' }

  it.each(['?', '!', '.'])('외국 논문의 제목이 %s로 끝나면 더 붙이지 않는다', (mark) => {
    const values = { ...rest, authors: people('Kay, Paul'), title: `Title${mark}` }
    expect(format('foreignArticle', values)).toBe(`Kay, Paul. (2010), Title${mark} *Language*.`)
    const chapter = { ...values, bookTitle: 'Book' }
    expect(format('foreignChapter', chapter)).toBe(`Kay, Paul. (2010), Title${mark} In *Book*.`)
  })

  it('외국 저자의 이름이 마침표로 끝나면 더 붙이지 않는다', () => {
    const one = { ...rest, authors: people('Austin, J. L.'), title: 'Title' }
    expect(format('foreignArticle', one)).toBe('Austin, J. L. (2010), Title. *Language*.')
    const two = { ...rest, authors: people('Austin, J.', 'Kay, Paul'), title: 'Title' }
    expect(format('foreignArticle', two)).toBe('Austin, J. and Paul Kay. (2010), Title. *Language*.')
  })

  it('맨 끝이 마침표로 끝나면 더 붙이지 않는다', () => {
    const values = { ...rest, authors: people('Kay, Paul'), title: 'Title', publisher: 'Wiley Inc.' }
    expect(format('foreignBook', values)).toBe('Kay, Paul. (2010), *Title*, Wiley Inc.')
  })
})

it('쓰는 중이라 꼭 필요한 칸이 비어 있어도 채운 칸만 보여 준다', () => {
  expect(format('book', {})).toBe('')
  expect(format('foreignChapter', { authors: [{ name: '', given: '' }] })).toBe('')
  expect(format('book', { title: '제목' })).toBe('『제목』.')
  expect(format('foreignBook', { authors: people('Kay, Paul'), title: 'Title' })).toBe(
    'Kay, Paul. *Title*.',
  )
})
