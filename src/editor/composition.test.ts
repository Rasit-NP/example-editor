import { describe, expect, it } from 'vitest'
import { isDuringComposition } from './composition'

describe('isDuringComposition', () => {
  it.each([
    ['조합하는 중의 키', { isComposing: true, keyCode: 13 }, true],
    ['입력기가 가져간 키', { isComposing: false, keyCode: 229 }, true],
    ['조합하지 않을 때의 키', { isComposing: false, keyCode: 13 }, false],
  ])('%s', (_, init, expected) => {
    expect(isDuringComposition(new KeyboardEvent('keydown', { key: 'Enter', ...init }))).toBe(expected)
  })
})
