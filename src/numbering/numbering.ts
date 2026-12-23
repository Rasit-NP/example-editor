import { getLabel, type LabelScheme } from './label'

/** 번호 계산에 필요한 만큼만 추린 예문. 하위 예문의 id는 문서 순서대로 넣는다. */
export interface ExampleSummary {
  id: string
  subExampleIds: readonly string[]
}

/** 이어진 두 개를 묶음 `(1가, 나)`과 범위 `(1가~나)` 중 어느 것으로 보일지 */
export type PairStyle = 'list' | 'range'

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
  /** 묶음·범위 참조에서 범위의 처음과 끝 사이에 넣는 기호 */
  rangeSymbol: string
  /** 묶음·범위 참조에서 떨어진 것끼리 사이에 넣는 글 */
  listSeparator: string
  /** 묶음·범위 참조에서 이어진 두 개를 보이는 방법 */
  pairStyle: PairStyle
}

export const DEFAULT_NUMBERING_SETTINGS: Readonly<NumberingSettings> = {
  labelScheme: 'syllable',
  exampleFormat: '({n})',
  subExampleFormat: '{s}.',
  exampleReferenceFormat: '({n})',
  subExampleReferenceFormat: '({n}{s})',
  rangeSymbol: '~',
  listSeparator: ', ',
  pairStyle: 'list',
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
  /** 예문 안에서 몇 번째 하위 예문인지. 1부터 센다. */
  order: number
  label: string
}

/** 예문이나 하위 예문의 id로 번호와 표시 글자를 찾는 맵 */
export type Numbering = ReadonlyMap<string, ExampleEntry | SubExampleEntry>

export interface ResolvedReference {
  /** `broken`은 대상이 문서에 없는 오류 참조다. */
  status: 'ok' | 'broken'
  text: string
}

/** 가리키는 것이 모두 사라진 참조나 인용이 보일 글자 */
export const BROKEN_REFERENCE_TEXT = '(??)'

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
      const order = subExampleIndex + 1
      const label = getLabel(settings.labelScheme, order)
      numbering.set(id, {
        kind: 'subExample',
        number,
        order,
        label,
        displayText: applyFormat(settings.subExampleFormat, number, label),
        referenceText: applyFormat(settings.subExampleReferenceFormat, number, label),
      })
    })
  })

  return numbering
}

/** 참조의 글자를 만드는 데 쓰는 표기 설정 */
export type ReferenceSettings = Pick<
  NumberingSettings,
  | 'exampleReferenceFormat'
  | 'subExampleReferenceFormat'
  | 'rangeSymbol'
  | 'listSeparator'
  | 'pairStyle'
>

type Entry = ExampleEntry | SubExampleEntry

/**
 * 참조가 보여 줄 글자를 구한다. 가리키는 것 가운데 문서에 있는 것만 문서 순서로 늘어놓고,
 * 이어진 것은 범위로, 떨어진 것은 묶음으로 보인다. 하나도 없으면 오류 참조로 알린다.
 */
export function resolveReference(
  numbering: Numbering,
  targetIds: readonly string[],
  settings: Readonly<ReferenceSettings>,
): ResolvedReference {
  const entries = [...new Set(targetIds)]
    .map((id) => numbering.get(id))
    .filter((entry) => entry !== undefined)
    .sort((a, b) => a.number - b.number || orderOf(a) - orderOf(b))
  if (entries.length === 0) return { status: 'broken', text: BROKEN_REFERENCE_TEXT }

  const { exampleReferenceFormat, subExampleReferenceFormat, listSeparator } = settings
  const chunks: string[] = []
  for (const group of splitWhile(entries, isSameChunk)) {
    const first = group[0]!
    if (first.kind === 'example') {
      for (const run of splitWhile(group, (a, b) => b.number === a.number + 1)) {
        const texts = run.map(({ number }) => applyFormat(exampleReferenceFormat, number))
        chunks.push(...joinRun(texts, settings))
      }
    } else {
      const runs = splitWhile(group as SubExampleEntry[], (a, b) => b.order === a.order + 1)
      const labels = runs.flatMap((run) => joinRun(run.map(({ label }) => label), settings))
      chunks.push(applyFormat(subExampleReferenceFormat, first.number, labels.join(listSeparator)))
    }
  }
  return { status: 'ok', text: chunks.join(listSeparator) }
}

/** 문서 안의 순서를 비교할 값. 예문은 그 예문의 하위 예문보다 앞이다. */
function orderOf(entry: Entry): number {
  return entry.kind === 'subExample' ? entry.order : 0
}

/** 한 덩어리로 보일 것끼리인지 본다. 예문은 예문끼리, 하위 예문은 같은 예문의 것끼리 모은다. */
function isSameChunk(a: Entry, b: Entry): boolean {
  return a.kind === b.kind && (a.kind === 'example' || a.number === b.number)
}

/** 이어진 것을 범위 하나로 줄인다. 둘이면 설정에 따라 묶음으로 둔다. */
function joinRun(texts: readonly string[], settings: Readonly<ReferenceSettings>): string[] {
  const isRange = texts.length >= 3 || (texts.length === 2 && settings.pairStyle === 'range')
  return isRange ? [`${texts[0]}${settings.rangeSymbol}${texts.at(-1)}`] : [...texts]
}

/** 바로 앞의 것과 `belongs`가 참인 동안 같은 무리에 넣는다. 순서는 그대로다. */
function splitWhile<T>(items: readonly T[], belongs: (previous: T, next: T) => boolean): T[][] {
  const groups: T[][] = []
  items.forEach((item, index) => {
    if (index > 0 && belongs(items[index - 1]!, item)) groups.at(-1)!.push(item)
    else groups.push([item])
  })
  return groups
}

/** 형식의 `{n}`과 `{s}`를 채운다. 기호가 없는 예문의 형식에 쓴 `{s}`는 그대로 둔다. */
export function applyFormat(format: string, number: number, label = '{s}'): string {
  // 바꿀 값을 문자열로 넘기면 `$&` 같은 글자가 특별하게 해석되므로 함수로 넘긴다.
  return format.replace(/\{[ns]\}/g, (token) => (token === '{n}' ? String(number) : label))
}
