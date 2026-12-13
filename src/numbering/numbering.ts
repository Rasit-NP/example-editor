import { getLabel, type LabelScheme } from './label'

/** 번호 계산에 필요한 만큼만 추린 예문. 하위 예문의 id는 문서 순서대로 넣는다. */
export interface ExampleSummary {
  id: string
  subExampleIds: readonly string[]
}

/** 표기 설정. 형식에서 `{n}`은 예문 번호, `{s}`는 하위 예문 기호로 바뀐다. */
export interface NumberingSettings {
  labelScheme: LabelScheme
  /** 예문 자리에 보이는 형식 */
  exampleFormat: string
  /** 하위 예문 자리에 보이는 형식 */
  subExampleFormat: string
  /** 예문을 가리키는 참조의 형식 */
  exampleReferenceFormat: string
  /** 하위 예문을 가리키는 참조의 형식 */
  subExampleReferenceFormat: string
}

export const DEFAULT_NUMBERING_SETTINGS: Readonly<NumberingSettings> = {
  labelScheme: 'syllable',
  exampleFormat: '({n})',
  subExampleFormat: '{s}.',
  exampleReferenceFormat: '({n})',
  subExampleReferenceFormat: '({n}{s})',
}

interface EntryTexts {
  /** 예문이나 하위 예문 자리에 보일 글자 */
  displayText: string
  /** 이 대상을 가리키는 참조로 보일 글자 */
  referenceText: string
}

export interface ExampleEntry extends EntryTexts {
  kind: 'example'
  number: number
}

export interface SubExampleEntry extends EntryTexts {
  kind: 'subExample'
  /** 이 하위 예문이 들어 있는 예문의 번호 */
  number: number
  label: string
}

/** 예문이나 하위 예문의 id로 번호와 표시 글자를 찾는 맵 */
export type Numbering = ReadonlyMap<string, ExampleEntry | SubExampleEntry>

export interface ResolvedReference {
  /** `broken`은 대상이 문서에 없는 오류 참조다. */
  status: 'ok' | 'broken'
  text: string
}

const BROKEN_REFERENCE_TEXT = '(??)'

/** 문서 순서대로 받은 예문 목록에 번호와 기호를 매긴다. id는 모두 서로 달라야 한다. */
export function computeNumbering(
  examples: readonly ExampleSummary[],
  settings: Readonly<NumberingSettings> = DEFAULT_NUMBERING_SETTINGS,
): Numbering {
  const numbering = new Map<string, ExampleEntry | SubExampleEntry>()

  examples.forEach((example, exampleIndex) => {
    const number = exampleIndex + 1
    numbering.set(example.id, {
      kind: 'example',
      number,
      displayText: applyFormat(settings.exampleFormat, number),
      referenceText: applyFormat(settings.exampleReferenceFormat, number),
    })

    example.subExampleIds.forEach((id, subExampleIndex) => {
      const label = getLabel(settings.labelScheme, subExampleIndex + 1)
      numbering.set(id, {
        kind: 'subExample',
        number,
        label,
        displayText: applyFormat(settings.subExampleFormat, number, label),
        referenceText: applyFormat(settings.subExampleReferenceFormat, number, label),
      })
    })
  })

  return numbering
}

/** 참조가 보여 줄 글자를 구한다. 대상이 없으면 오류 참조로 알린다. */
export function resolveReference(numbering: Numbering, targetId: string): ResolvedReference {
  const target = numbering.get(targetId)
  return target
    ? { status: 'ok', text: target.referenceText }
    : { status: 'broken', text: BROKEN_REFERENCE_TEXT }
}

/** 형식의 `{n}`과 `{s}`를 채운다. 기호가 없는 예문의 형식에 쓴 `{s}`는 그대로 둔다. */
export function applyFormat(format: string, number: number, label = '{s}'): string {
  // 바꿀 값을 문자열로 넘기면 `$&` 같은 글자가 특별하게 해석되므로 함수로 넘긴다.
  return format.replace(/\{[ns]\}/g, (token) => (token === '{n}' ? String(number) : label))
}
