import { getLabel, LABEL_SCHEMES, type LabelScheme } from '../numbering/label'
import {
  applyFormat,
  computeNumbering,
  resolveReference,
  type NumberingSettings,
  type PairStyle,
} from '../numbering/numbering'
import {
  isValidFormat,
  isValidJoiner,
  PAIR_STYLES,
  REQUIRED_TOKENS,
  type FormatKey,
  type JoinerKey,
} from '../numbering/settings'
import {
  addSelect,
  addTextRow,
  createHelp,
  EMPTY_REASON,
  type RowContext,
  type TextRow,
} from './settingsRows'

const SCHEME_NAMES: Record<LabelScheme, string> = {
  syllable: '가나다',
  consonant: '자음',
  roman: '로마자',
}

const MISSING_REASONS = {
  '{n}': '{n}이 없어서 적용할 수 없습니다. 예문 번호가 들어갈 자리에 {n}을 넣어 주세요.',
  '{s}': '{s}가 없어서 적용할 수 없습니다. 하위 예문 기호가 들어갈 자리에 {s}를 넣어 주세요.',
}

/** 미리 보기에 쓰는 문서: 예문 (1)~(5)가 있고 (1)에 하위 예문 가~다가 있다. */
const SAMPLE = [
  { id: 'e1', subExampleIds: ['s1', 's2', 's3'] },
  ...['e2', 'e3', 'e4', 'e5'].map((id) => ({ id, subExampleIds: [] })),
]

/** 미리 보기 문서에서 `targetIds`를 가리키는 참조가 보일 글자 */
function previewReference(targetIds: string[], settings: Readonly<NumberingSettings>): string {
  return resolveReference(computeNumbering(SAMPLE, settings), targetIds, settings).text
}

function numberingRow(
  key: FormatKey | JoinerKey,
  name: string,
  presets: readonly string[],
  preview: (settings: Readonly<NumberingSettings>) => string,
  explainInvalid: TextRow['explainInvalid'],
): TextRow {
  const write: TextRow['write'] = (settings, value) => ({
    ...settings,
    numbering: { ...settings.numbering, [key]: value },
  })
  return {
    key,
    name,
    presets,
    read: ({ numbering }) => numbering[key],
    write,
    preview: (value, settings) => preview(write(settings, value).numbering),
    explainInvalid,
  }
}

function formatRow(key: FormatKey, name: string, presets: readonly string[]): TextRow {
  const isSub = key === 'subExampleFormat' || key === 'subExampleReferenceFormat'
  return numberingRow(
    key,
    name,
    presets,
    (settings) =>
      applyFormat(settings[key], 1, isSub ? getLabel(settings.labelScheme, 1) : undefined),
    (value) => (isValidFormat(key, value) ? null : MISSING_REASONS[REQUIRED_TOKENS[key]]),
  )
}

function joinerRow(
  key: JoinerKey,
  name: string,
  presets: readonly string[],
  targetIds: string[],
): TextRow {
  return numberingRow(
    key,
    name,
    presets,
    (settings) => previewReference(targetIds, settings),
    (value) => (isValidJoiner(value) ? null : EMPTY_REASON),
  )
}

const NUMBERING_ROWS: readonly TextRow[] = [
  formatRow('exampleFormat', '예문 번호', ['({n})', '[{n}]', '{n}.']),
  formatRow('subExampleFormat', '하위 예문 기호', ['{s}.', '{s})', '({s})']),
  formatRow('exampleReferenceFormat', '예문 참조', ['({n})', '[{n}]']),
  formatRow('subExampleReferenceFormat', '하위 예문 참조', ['({n}{s})', '({n}){s}', '({n}-{s})']),
  joinerRow('rangeSymbol', '범위 기호', ['~', '-'], ['e3', 'e4', 'e5']),
  joinerRow('listSeparator', '묶음 사이', [', ', ','], ['s1', 's3']),
]

const PAIR_STYLE_NAMES: Record<PairStyle, string> = { list: '묶음', range: '범위' }

/** 예문 번호와 참조의 표기를 고치는 갈래 */
export function createNumberingSection(context: RowContext): HTMLElement {
  const { current, choose, onRefresh } = context
  const chooseNumbering = (change: Partial<NumberingSettings>) => {
    const settings = current()
    choose({ ...settings, numbering: { ...settings.numbering, ...change } })
  }
  const dom = document.createElement('section')

  const schemeSelect = addSelect(dom, 'settings-label-scheme', '하위 예문 기호 체계').select
  for (const scheme of LABEL_SCHEMES) {
    const labels = [1, 2, 3].map((order) => getLabel(scheme, order)).join(', ')
    schemeSelect.append(new Option(`${SCHEME_NAMES[scheme]} (${labels})`, scheme))
  }
  schemeSelect.value = current().numbering.labelScheme
  schemeSelect.addEventListener('change', () => {
    chooseNumbering({ labelScheme: schemeSelect.value as LabelScheme })
  })

  for (const row of NUMBERING_ROWS) addTextRow(dom, row, context)

  const pairSelect = addSelect(dom, 'settings-pairStyle', '이어진 두 개').select
  const pairOptions = PAIR_STYLES.map((style) => new Option('', style))
  pairSelect.append(...pairOptions)
  const refreshPair = () => {
    for (const option of pairOptions) {
      const pairStyle = option.value as PairStyle
      const shown = previewReference(['s1', 's2'], { ...current().numbering, pairStyle })
      option.text = `${PAIR_STYLE_NAMES[pairStyle]} ${shown}`
    }
  }
  pairSelect.value = current().numbering.pairStyle
  refreshPair()
  onRefresh(refreshPair)
  pairSelect.addEventListener('change', () => {
    chooseNumbering({ pairStyle: pairSelect.value as PairStyle })
  })

  dom.append(
    createHelp(
      '직접 입력할 때 {n}은 예문 번호로, {s}는 하위 예문 기호로 바뀝니다. 예를 들어 ({n}-{s})는 (1-가)가 됩니다. Enter를 누르거나 입력 칸을 벗어나면 문서에 적용됩니다.',
    ),
  )
  return dom
}
