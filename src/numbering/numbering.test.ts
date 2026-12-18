import { describe, expect, it } from 'vitest'
import {
  computeNumbering,
  DEFAULT_NUMBERING_SETTINGS,
  resolveReference,
  type ExampleSummary,
  type NumberingSettings,
} from './numbering'

function example(id: string, ...subExampleIds: string[]): ExampleSummary {
  return { id, subExampleIds }
}

/** 기본 설정에서 일부만 바꿔 번호를 매긴다. */
function numberWith(settings: Partial<NumberingSettings>, examples: ExampleSummary[]) {
  return computeNumbering(examples, { ...DEFAULT_NUMBERING_SETTINGS, ...settings })
}

/** 주어진 id들이 예문 자리에 보이는 글자 */
function displayTexts(examples: ExampleSummary[], ...ids: string[]) {
  const numbering = computeNumbering(examples)
  return ids.map((id) => numbering.get(id)?.displayText)
}

/** 주어진 id를 가리키는 참조가 보여 주는 글자 */
function referenceText(examples: ExampleSummary[], targetId: string) {
  return resolveReference(computeNumbering(examples), [targetId], DEFAULT_NUMBERING_SETTINGS).text
}

describe('computeNumbering', () => {
  it('예문이 없으면 결과도 비어 있다', () => {
    expect(computeNumbering([]).size).toBe(0)
  })

  it('예문에는 문서 순서대로 1부터 번호를 매긴다', () => {
    const numbering = computeNumbering([example('x'), example('y', 'y1'), example('z')])

    expect(numbering.get('x')).toEqual({
      kind: 'example',
      number: 1,
      displayText: '(1)',
      referenceText: '(1)',
    })
    expect(numbering.get('y')?.number).toBe(2)
    expect(numbering.get('z')?.number).toBe(3)
  })

  it('하위 예문의 기호는 예문마다 처음부터 다시 시작한다', () => {
    const numbering = computeNumbering([example('x', 'x1', 'x2'), example('y', 'y1', 'y2')])

    expect(numbering.get('x2')).toEqual({
      kind: 'subExample',
      number: 1,
      order: 2,
      label: '나',
      displayText: '나.',
      referenceText: '(1나)',
    })
    expect(numbering.get('y1')).toEqual({
      kind: 'subExample',
      number: 2,
      order: 1,
      label: '가',
      displayText: '가.',
      referenceText: '(2가)',
    })
  })

  it('하위 예문이 한 글자 기호보다 많아도 이어서 붙인다', () => {
    const ids = Array.from({ length: 27 }, (_, index) => `s${index + 1}`)
    const examples = [example('x', ...ids)]

    expect(numberWith({ labelScheme: 'syllable' }, examples).get('s15')?.referenceText).toBe('(1거)')
    expect(numberWith({ labelScheme: 'consonant' }, examples).get('s15')?.referenceText).toBe('(1ㄱㄱ)')
    expect(numberWith({ labelScheme: 'roman' }, examples).get('s27')?.referenceText).toBe('(1aa)')
  })
})

describe('표시 형식', () => {
  const examples = [example('x'), example('y', 'y1', 'y2')]

  it.each([
    ['syllable', '나.', '(2나)'],
    ['consonant', 'ㄴ.', '(2ㄴ)'],
    ['roman', 'b.', '(2b)'],
  ] as const)('%s 체계의 기호로 표시한다', (labelScheme, displayText, text) => {
    const entry = numberWith({ labelScheme }, examples).get('y2')

    expect(entry?.displayText).toBe(displayText)
    expect(entry?.referenceText).toBe(text)
  })

  it.each([
    ['({n}{s})', '(2나)'],
    ['({n}){s}', '(2)나'],
    ['({n}-{s})', '(2-나)'],
    ['{s}/{n}/{s}', '나/2/나'],
  ])('하위 예문 참조 형식 %s는 %s로 표시한다', (subExampleReferenceFormat, expected) => {
    const numbering = numberWith({ subExampleReferenceFormat }, examples)

    expect(numbering.get('y2')?.referenceText).toBe(expected)
  })

  it('예문 자리와 참조의 형식을 따로 정한다', () => {
    const numbering = numberWith(
      {
        exampleFormat: '[{n}]',
        subExampleFormat: '{s})',
        exampleReferenceFormat: '예문 {n}',
        subExampleReferenceFormat: '예문 {n}{s}',
      },
      examples,
    )

    expect(numbering.get('y')).toMatchObject({ displayText: '[2]', referenceText: '예문 2' })
    expect(numbering.get('y1')).toMatchObject({ displayText: '가)', referenceText: '예문 2가' })
  })

  it.each([
    ['$&{n}$1{s}$$', '$&2$1나$$'],
    ["$`{n}$'{s}", "$`2$'나"],
    ['\\{n}.*{s}{x}', '\\2.*나{x}'],
  ])('형식에 든 특수 문자를 그대로 둔다: %s', (subExampleReferenceFormat, expected) => {
    const numbering = numberWith({ subExampleReferenceFormat }, examples)

    expect(numbering.get('y2')?.referenceText).toBe(expected)
  })

  it('기호가 없는 예문의 형식에 쓴 {s}는 그대로 둔다', () => {
    const numbering = numberWith({ exampleReferenceFormat: '({n}{s})' }, examples)

    expect(numbering.get('x')?.referenceText).toBe('(1{s})')
  })
})

describe('resolveReference', () => {
  it('대상이 있으면 정상 참조로 표시한다', () => {
    const numbering = computeNumbering([example('x', 'x1')])

    expect(resolveReference(numbering, ['x'], DEFAULT_NUMBERING_SETTINGS)).toEqual({ status: 'ok', text: '(1)' })
    expect(resolveReference(numbering, ['x1'], DEFAULT_NUMBERING_SETTINGS)).toEqual({ status: 'ok', text: '(1가)' })
  })

  it('대상이 없으면 오류 참조로 표시한다', () => {
    const before = [example('x'), example('y', 'y1')]
    const after = [example('x')]

    expect(resolveReference(computeNumbering(before), ['y'], DEFAULT_NUMBERING_SETTINGS).status).toBe('ok')
    expect(resolveReference(computeNumbering(after), ['y'], DEFAULT_NUMBERING_SETTINGS)).toEqual({ status: 'broken', text: '(??)' })
    expect(resolveReference(computeNumbering(after), ['y1'], DEFAULT_NUMBERING_SETTINGS)).toEqual({ status: 'broken', text: '(??)' })
  })
})

describe('수용 시나리오', () => {
  it('(3)을 맨 앞으로 옮기면 다시 매겨지고 참조는 (1)이 된다', () => {
    const before = [example('a'), example('b'), example('c')]
    const after = [example('c'), example('a'), example('b')]

    expect(referenceText(before, 'c')).toBe('(3)')
    expect(displayTexts(after, 'c', 'a', 'b')).toEqual(['(1)', '(2)', '(3)'])
    expect(referenceText(after, 'c')).toBe('(1)')
  })

  it('(1)과 (2) 사이에 예문을 넣으면 기존 (2)의 참조는 (3)이 된다', () => {
    const before = [example('a'), example('b')]
    const after = [example('a'), example('new'), example('b')]

    expect(referenceText(before, 'b')).toBe('(2)')
    expect(displayTexts(after, 'a', 'new', 'b')).toEqual(['(1)', '(2)', '(3)'])
    expect(referenceText(after, 'b')).toBe('(3)')
  })

  it('(1나)를 (2)의 첫 하위 예문으로 옮기면 참조와 남은 기호가 새 위치에 맞는다', () => {
    const before = [example('a', 'a1', 'a2', 'a3'), example('b', 'b1', 'b2')]
    const after = [example('a', 'a1', 'a3'), example('b', 'a2', 'b1', 'b2')]

    expect(referenceText(before, 'a2')).toBe('(1나)')
    expect(referenceText(after, 'a2')).toBe('(2가)')
    expect(displayTexts(after, 'a1', 'a3')).toEqual(['가.', '나.'])
    expect(displayTexts(after, 'a2', 'b1', 'b2')).toEqual(['가.', '나.', '다.'])
    expect(referenceText(after, 'a3')).toBe('(1나)')
    expect(referenceText(after, 'b1')).toBe('(2나)')
  })
})

describe('묶음·범위 참조', () => {
  /** 예문 (1)~(8). (1)에는 하위 예문 가~바, (2)에는 가~나가 있다. */
  const examples = [
    example('e1', 'a', 'b', 'c', 'd', 'e', 'f'),
    example('e2', 'g', 'h'),
    ...['e3', 'e4', 'e5', 'e6', 'e7', 'e8'].map((id) => example(id)),
  ]

  function show(targetIds: string[], settings: Partial<NumberingSettings> = {}) {
    const numbering = computeNumbering(examples, { ...DEFAULT_NUMBERING_SETTINGS, ...settings })
    return resolveReference(numbering, targetIds, { ...DEFAULT_NUMBERING_SETTINGS, ...settings })
      .text
  }

  it.each([
    ['셋 이상 이어진 예문은 범위', ['e3', 'e4', 'e5'], '(3)~(5)'],
    ['둘이 이어진 예문은 묶음', ['e3', 'e4'], '(3), (4)'],
    ['하나면 지금과 같다', ['e3'], '(3)'],
    ['떨어진 예문은 묶음', ['e3', 'e5', 'e8'], '(3), (5), (8)'],
    ['범위와 떨어진 것', ['e3', 'e4', 'e5', 'e8'], '(3)~(5), (8)'],
    ['셋 이상 이어진 하위 예문은 범위', ['a', 'b', 'c'], '(1가~다)'],
    ['둘이 이어진 하위 예문은 묶음', ['a', 'b'], '(1가, 나)'],
    ['하위 예문의 범위와 떨어진 것', ['a', 'b', 'c', 'e'], '(1가~다, 마)'],
    ['떨어진 하위 예문', ['a', 'c', 'e'], '(1가, 다, 마)'],
    ['여러 예문의 하위 예문', ['a', 'b', 'g'], '(1가, 나), (2가)'],
    ['예문과 그 하위 예문', ['e1', 'a'], '(1), (1가)'],
  ])('%s: %s → %s', (_name, targetIds, expected) => {
    expect(show(targetIds)).toBe(expected)
  })

  it('가리키는 것을 넣은 순서와 상관없이 문서 순서로 늘어놓고, 겹친 것은 한 번만 쓴다', () => {
    expect(show(['e5', 'e3', 'e4', 'e3'])).toBe('(3)~(5)')
    expect(show(['c', 'a', 'b', 'g'])).toBe('(1가~다), (2가)')
  })

  it('이어진 두 개를 범위로 보이게 할 수 있다', () => {
    expect(show(['e3', 'e4'], { pairStyle: 'range' })).toBe('(3)~(4)')
    expect(show(['a', 'b', 'e'], { pairStyle: 'range' })).toBe('(1가~나, 마)')
    expect(show(['e3', 'e5'], { pairStyle: 'range' })).toBe('(3), (5)')
  })

  it('범위 기호와 묶음 사이의 글을 설정으로 바꾼다', () => {
    const settings = { rangeSymbol: '–', listSeparator: '; ' }
    expect(show(['e3', 'e4', 'e5', 'e8'], settings)).toBe('(3)–(5); (8)')
    expect(show(['a', 'b', 'c', 'e', 'g'], settings)).toBe('(1가–다; 마); (2가)')
  })

  it.each([
    ['({n}){s}', '(1)가~다'],
    ['({n}-{s})', '(1-가~다)'],
  ])('하위 예문 참조 형식이 %s이면 기호 자리에 넣는다: %s', (format, expected) => {
    expect(show(['a', 'b', 'c'], { subExampleReferenceFormat: format })).toBe(expected)
  })

  it('예문 범위는 예문 참조 형식을 두 번 쓴다', () => {
    expect(show(['e3', 'e4', 'e5'], { exampleReferenceFormat: '[{n}]' })).toBe('[3]~[5]')
    expect(show(['a', 'b', 'c'], { labelScheme: 'roman' })).toBe('(1a~c)')
  })

  it('옮겨져서 이어지지 않게 되면 나눠서 보여 준다', () => {
    // (3)~(5)의 (4)를 맨 뒤로 옮겼다.
    const moved = [...examples.filter(({ id }) => id !== 'e4'), example('e4')]
    const numbering = computeNumbering(moved)
    const ids = ['e3', 'e4', 'e5']
    expect(resolveReference(numbering, ids, DEFAULT_NUMBERING_SETTINGS).text).toBe('(3), (4), (8)')
    const range = { ...DEFAULT_NUMBERING_SETTINGS, pairStyle: 'range' as const }
    expect(resolveReference(numbering, ids, range).text).toBe('(3)~(4), (8)')
  })

  it('범위 한가운데에 새로 넣은 예문은 범위에 들어가지 않는다', () => {
    const inserted = [...examples.slice(0, 3), example('new'), ...examples.slice(3)]
    const numbering = computeNumbering(inserted)
    const ids = ['e3', 'e4', 'e5']
    expect(resolveReference(numbering, ids, DEFAULT_NUMBERING_SETTINGS).text).toBe('(3), (5), (6)')
    const range = { ...DEFAULT_NUMBERING_SETTINGS, pairStyle: 'range' as const }
    expect(resolveReference(numbering, ids, range).text).toBe('(3), (5)~(6)')
  })

  it('지운 것은 빼고 남은 것만 보여 준다', () => {
    expect(show(['e3', 'gone', 'e5'])).toBe('(3), (5)')
    expect(show(['a', 'gone', 'c'])).toBe('(1가, 다)')
  })

  it('모두 지웠으면 오류 참조다', () => {
    const numbering = computeNumbering(examples)
    expect(resolveReference(numbering, ['gone', 'lost'], DEFAULT_NUMBERING_SETTINGS)).toEqual({
      status: 'broken',
      text: '(??)',
    })
    expect(resolveReference(numbering, [], DEFAULT_NUMBERING_SETTINGS).status).toBe('broken')
  })
})
