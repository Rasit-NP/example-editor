import { afterEach, describe, expect, it } from 'vitest'
import { formatNumbers, listTargets, parseNumbers } from './referenceTargets'
import { TestEditor } from './testEditor'

let test: TestEditor

afterEach(() => test.destroy())

describe('고른 것을 번호로 적기', () => {
  /** 예문 (1)~(6). (1)에는 하위 예문 가~마, (2)에는 가~나가 있다. */
  const LINES = [
    '|',
    '(1) 하나',
    ...['가', '나', '다', '라', '마'].map((label) => `${label}. ${label}`),
    '(2) 둘',
    '가. 가',
    '나. 나',
    ...['셋', '넷', '다섯', '여섯'].map((text, i) => `(${i + 3}) ${text}`),
  ]

  it.each([
    [['(3)'], '3'],
    [['(3)', '(4)'], '3, 4'],
    [['(3)', '(4)', '(5)'], '3~5'],
    [['(1)', '(3)', '(4)', '(5)', '(6)'], '1, 3~6'],
    [['(1가)'], '1가'],
    [['(1가)', '(1나)'], '1가, 나'],
    [['(1가)', '(1나)', '(1다)', '(1마)'], '1가~다, 마'],
    [['(1)', '(1가)'], '1, 1가'],
    [['(1라)', '(1마)', '(2가)'], '1라, 마, 2가'],
    [['(1마)', '(2가)', '(2나)'], '1마, 2가, 나'],
    [['(1가)', '(2)', '(2가)'], '1가, 2, 2가'],
  ])('%j를 %s로 적고, 다시 읽으면 같은 것이다', (references, expected) => {
    test = new TestEditor(...LINES)
    const targets = listTargets(test.editor.state)
    const ids = references.map((text) => targets.find((t) => t.referenceText === text)!.id)
    const text = formatNumbers(targets, ids)
    expect(text).toBe(expected)
    if (ids.length > 1) expect(parseNumbers(targets, text)).toEqual(ids)
  })

  it('문서에 없는 것은 뺀다', () => {
    test = new TestEditor(...LINES)
    const targets = listTargets(test.editor.state)
    expect(formatNumbers(targets, ['없음', targets[0]!.id])).toBe('1')
    expect(formatNumbers(targets, ['없음'])).toBe('')
  })
})
