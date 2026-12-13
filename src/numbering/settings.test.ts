import { describe, expect, it } from 'vitest'
import { DEFAULT_NUMBERING_SETTINGS } from './numbering'
import { isSameSettings, isValidFormat, parseNumberingSettings } from './settings'

describe('isValidFormat', () => {
  it.each([
    ['exampleFormat', '[{n}]', '({s})'],
    ['exampleReferenceFormat', '예문 {n}', '예문'],
    ['subExampleFormat', '{s})', '{n}.'],
    ['subExampleReferenceFormat', '({n}-{s})', '({n})'],
  ] as const)('%s에는 %s를 쓸 수 있고 %s는 쓸 수 없다', (key, valid, invalid) => {
    expect(isValidFormat(key, valid)).toBe(true)
    expect(isValidFormat(key, invalid)).toBe(false)
    expect(isValidFormat(key, '')).toBe(false)
  })
})

describe('parseNumberingSettings', () => {
  const custom = { ...DEFAULT_NUMBERING_SETTINGS, labelScheme: 'roman', exampleFormat: '[{n}]' }

  it('올바른 설정은 그대로 읽고 모르는 값은 버린다', () => {
    expect(parseNumberingSettings({ ...custom, other: 1 })).toEqual(custom)
  })

  it.each([
    ['null', null],
    ['글자', 'roman'],
    ['배열', []],
    ['빠진 형식', { labelScheme: 'roman' }],
    ['모르는 기호 체계', { ...custom, labelScheme: 'greek' }],
    ['글자가 아닌 형식', { ...custom, exampleFormat: 1 }],
    ['번호가 없는 형식', { ...custom, exampleReferenceFormat: '()' }],
    ['기호가 없는 형식', { ...custom, subExampleReferenceFormat: '({n})' }],
  ])('%s이면 null이다', (_name, value) => {
    expect(parseNumberingSettings(value)).toBeNull()
  })
})

describe('isSameSettings', () => {
  it('기호 체계와 네 형식이 모두 같아야 같다', () => {
    const settings = { ...DEFAULT_NUMBERING_SETTINGS }
    expect(isSameSettings(settings, DEFAULT_NUMBERING_SETTINGS)).toBe(true)
    expect(isSameSettings({ ...settings, labelScheme: 'roman' }, settings)).toBe(false)
    expect(isSameSettings({ ...settings, subExampleFormat: '{s})' }, settings)).toBe(false)
  })
})
