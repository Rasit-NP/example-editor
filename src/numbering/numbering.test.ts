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
  return resolveReference(computeNumbering(examples), targetId).text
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
      label: '나',
      displayText: '나.',
      referenceText: '(1나)',
    })
    expect(numbering.get('y1')).toEqual({
      kind: 'subExample',
      number: 2,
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

    expect(resolveReference(numbering, 'x')).toEqual({ status: 'ok', text: '(1)' })
    expect(resolveReference(numbering, 'x1')).toEqual({ status: 'ok', text: '(1가)' })
  })

  it('대상이 없으면 오류 참조로 표시한다', () => {
    const before = [example('x'), example('y', 'y1')]
    const after = [example('x')]

    expect(resolveReference(computeNumbering(before), 'y').status).toBe('ok')
    expect(resolveReference(computeNumbering(after), 'y')).toEqual({ status: 'broken', text: '(??)' })
    expect(resolveReference(computeNumbering(after), 'y1')).toEqual({ status: 'broken', text: '(??)' })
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
