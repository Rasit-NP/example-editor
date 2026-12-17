import { LABEL_SCHEMES } from './label'
import { DEFAULT_NUMBERING_SETTINGS, type NumberingSettings, type PairStyle } from './numbering'

export type FormatKey =
  | 'exampleFormat'
  | 'subExampleFormat'
  | 'exampleReferenceFormat'
  | 'subExampleReferenceFormat'

/** 묶음·범위 참조에서 떨어진 것과 이어진 것을 나누는 글 */
export type JoinerKey = 'rangeSymbol' | 'listSeparator'

export const PAIR_STYLES: readonly PairStyle[] = ['list', 'range']

/** 형식마다 꼭 들어가야 하는 자리. 없으면 예문이나 하위 예문을 서로 구별할 수 없다. */
export const REQUIRED_TOKENS: Readonly<Record<FormatKey, '{n}' | '{s}'>> = {
  exampleFormat: '{n}',
  subExampleFormat: '{s}',
  exampleReferenceFormat: '{n}',
  subExampleReferenceFormat: '{s}',
}

const FORMAT_KEYS = Object.keys(REQUIRED_TOKENS) as readonly FormatKey[]

/** 번호나 기호가 들어갈 자리가 있어서 쓸 수 있는 형식인지 본다. */
export function isValidFormat(key: FormatKey, format: string): boolean {
  return format.includes(REQUIRED_TOKENS[key])
}

/** 범위 기호와 묶음 사이의 글로 쓸 수 있는지 본다. 비어 있으면 번호와 기호가 붙어서 읽을 수 없다. */
export function isValidJoiner(text: string): boolean {
  return text !== ''
}

export function isSameSettings(
  a: Readonly<NumberingSettings>,
  b: Readonly<NumberingSettings>,
): boolean {
  return (
    a.labelScheme === b.labelScheme &&
    FORMAT_KEYS.every((key) => a[key] === b[key]) &&
    a.rangeSymbol === b.rangeSymbol &&
    a.listSeparator === b.listSeparator &&
    a.pairStyle === b.pairStyle
  )
}

/**
 * 저장해 둔 값을 표기 설정으로 읽는다. 하나라도 빠졌거나 쓸 수 없는 값이면 null이다.
 * 다만 묶음·범위 참조의 설정은 그 전에 저장한 것에 없으므로, 빠졌으면 기본값을 쓴다.
 */
export function parseNumberingSettings(value: unknown): NumberingSettings | null {
  if (typeof value !== 'object' || value === null) return null
  const candidate = value as Record<keyof NumberingSettings, unknown>

  const labelScheme = LABEL_SCHEMES.find((scheme) => scheme === candidate.labelScheme)
  if (!labelScheme) return null

  const readFormat = (key: FormatKey): string | null => {
    const format = candidate[key]
    return typeof format === 'string' && isValidFormat(key, format) ? format : null
  }
  const exampleFormat = readFormat('exampleFormat')
  const subExampleFormat = readFormat('subExampleFormat')
  const exampleReferenceFormat = readFormat('exampleReferenceFormat')
  const subExampleReferenceFormat = readFormat('subExampleReferenceFormat')
  if (
    exampleFormat === null ||
    subExampleFormat === null ||
    exampleReferenceFormat === null ||
    subExampleReferenceFormat === null
  ) {
    return null
  }

  const readJoiner = (key: JoinerKey): string | null => {
    const text = candidate[key]
    if (text === undefined) return DEFAULT_NUMBERING_SETTINGS[key]
    return typeof text === 'string' && isValidJoiner(text) ? text : null
  }
  const rangeSymbol = readJoiner('rangeSymbol')
  const listSeparator = readJoiner('listSeparator')
  const pairStyle =
    candidate.pairStyle === undefined
      ? DEFAULT_NUMBERING_SETTINGS.pairStyle
      : PAIR_STYLES.find((style) => style === candidate.pairStyle)
  if (rangeSymbol === null || listSeparator === null || !pairStyle) return null

  return {
    labelScheme,
    exampleFormat,
    subExampleFormat,
    exampleReferenceFormat,
    subExampleReferenceFormat,
    rangeSymbol,
    listSeparator,
    pairStyle,
  }
}
