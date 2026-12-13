import { LABEL_SCHEMES } from './label'
import type { NumberingSettings } from './numbering'

export type FormatKey = Exclude<keyof NumberingSettings, 'labelScheme'>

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

export function isSameSettings(
  a: Readonly<NumberingSettings>,
  b: Readonly<NumberingSettings>,
): boolean {
  return a.labelScheme === b.labelScheme && FORMAT_KEYS.every((key) => a[key] === b[key])
}

/** 저장해 둔 값을 표기 설정으로 읽는다. 하나라도 빠졌거나 쓸 수 없는 값이면 null이다. */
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
  return {
    labelScheme,
    exampleFormat,
    subExampleFormat,
    exampleReferenceFormat,
    subExampleReferenceFormat,
  }
}
