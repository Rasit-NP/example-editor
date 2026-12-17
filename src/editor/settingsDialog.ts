import type { Editor } from '@tiptap/core'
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
import { getNumberingSettings, setNumberingSettings } from './exampleNumbering'
import { openModal } from './modalDialog'

const SCHEME_NAMES: Record<LabelScheme, string> = {
  syllable: '가나다',
  consonant: '자음',
  roman: '로마자',
}

/** 글을 고르는 줄. 보기에 없는 것은 직접 입력한다. */
interface TextRow {
  key: FormatKey | JoinerKey
  name: string
  presets: readonly string[]
  /** 이 글을 쓰면 어떻게 보이는지 */
  preview: (value: string, settings: Readonly<NumberingSettings>) => string
}

const MISSING_REASONS = {
  '{n}': '{n}이 없어서 적용할 수 없습니다. 예문 번호가 들어갈 자리에 {n}을 넣어 주세요.',
  '{s}': '{s}가 없어서 적용할 수 없습니다. 하위 예문 기호가 들어갈 자리에 {s}를 넣어 주세요.',
}
const EMPTY_REASON = '비워 둘 수 없습니다. 넣을 글이나 기호를 입력해 주세요.'

/** 미리 보기에 쓰는 문서: 예문 (1)~(5)가 있고 (1)에 하위 예문 가~다가 있다. */
const SAMPLE = [
  { id: 'e1', subExampleIds: ['s1', 's2', 's3'] },
  ...['e2', 'e3', 'e4', 'e5'].map((id) => ({ id, subExampleIds: [] })),
]

/** 미리 보기 문서에서 `targetIds`를 가리키는 참조가 보일 글자 */
function previewReference(targetIds: string[], settings: Readonly<NumberingSettings>): string {
  return resolveReference(computeNumbering(SAMPLE, settings), targetIds, settings).text
}

function formatRow(key: FormatKey, name: string, presets: readonly string[]): TextRow {
  const isSub = key === 'subExampleFormat' || key === 'subExampleReferenceFormat'
  const preview = (format: string, settings: Readonly<NumberingSettings>) =>
    applyFormat(format, 1, isSub ? getLabel(settings.labelScheme, 1) : undefined)
  return { key, name, presets, preview }
}

const TEXT_ROWS: readonly TextRow[] = [
  formatRow('exampleFormat', '예문 번호', ['({n})', '[{n}]', '{n}.']),
  formatRow('subExampleFormat', '하위 예문 기호', ['{s}.', '{s})', '({s})']),
  formatRow('exampleReferenceFormat', '예문 참조', ['({n})', '[{n}]']),
  formatRow('subExampleReferenceFormat', '하위 예문 참조', ['({n}{s})', '({n}){s}', '({n}-{s})']),
  {
    key: 'rangeSymbol',
    name: '범위 기호',
    presets: ['~', '-'],
    preview: (rangeSymbol, settings) =>
      previewReference(['e3', 'e4', 'e5'], { ...settings, rangeSymbol }),
  },
  {
    key: 'listSeparator',
    name: '묶음 사이',
    presets: [', ', ','],
    preview: (listSeparator, settings) =>
      previewReference(['s1', 's3'], { ...settings, listSeparator }),
  },
]

const PAIR_STYLE_NAMES: Record<PairStyle, string> = { list: '묶음', range: '범위' }

function isValidText(key: FormatKey | JoinerKey, value: string): boolean {
  return key === 'rangeSymbol' || key === 'listSeparator'
    ? isValidJoiner(value)
    : isValidFormat(key, value)
}

function explainInvalid(key: FormatKey | JoinerKey): string {
  return key === 'rangeSymbol' || key === 'listSeparator'
    ? EMPTY_REASON
    : MISSING_REASONS[REQUIRED_TOKENS[key]]
}

/** 목록에서 [직접 입력]을 나타내는 값. 번호나 기호가 없어서 형식과 겹치지 않는다. */
const CUSTOM = 'custom'

/**
 * 표기 설정을 바꾸는 창을 띄운다. 바꾸면 문서에 바로 반영하고 `onChoose`로 새 설정을 알린다.
 * 직접 입력하는 형식은 쓰다 만 것이 반영되지 않게, Enter를 누르거나 칸을 벗어날 때 반영한다.
 */
export function openSettingsDialog(
  editor: Editor,
  onChoose?: (settings: Readonly<NumberingSettings>) => void,
) {
  const current = () => getNumberingSettings(editor.state)
  const choose = (change: Partial<NumberingSettings>) => {
    setNumberingSettings(editor, { ...current(), ...change })
    onChoose?.(current())
    // 보기의 미리 보기는 다른 설정에도 따른다.
    for (const refresh of refreshRows) refresh()
  }

  const dom = document.createElement('dialog')
  dom.className = 'settings-dialog'
  const title = document.createElement('h2')
  title.id = 'settings-title'
  title.textContent = '설정'
  dom.setAttribute('aria-labelledby', title.id)
  dom.append(title)

  const schemeSelect = addSelect(dom, 'settings-label-scheme', '하위 예문 기호 체계').select
  for (const scheme of LABEL_SCHEMES) {
    const labels = [1, 2, 3].map((order) => getLabel(scheme, order)).join(', ')
    schemeSelect.append(new Option(`${SCHEME_NAMES[scheme]} (${labels})`, scheme))
  }
  schemeSelect.value = current().labelScheme

  const refreshRows: (() => void)[] = []
  for (const { key, name, presets, preview } of TEXT_ROWS) {
    const { row, select } = addSelect(dom, `settings-${key}`, name)
    const options = presets.map((preset) => new Option('', preset))
    select.append(...options, new Option('직접 입력', CUSTOM))

    const custom = document.createElement('div')
    custom.className = 'settings-custom'
    const input = document.createElement('input')
    input.type = 'text'
    input.autocomplete = 'off'
    input.spellcheck = false
    input.setAttribute('aria-label', `${name} 직접 입력`)
    const message = document.createElement('p')
    message.id = `settings-${key}-message`
    message.setAttribute('role', 'status')
    input.setAttribute('aria-describedby', message.id)
    custom.append(input, message)
    row.append(custom)

    /** 보기와 미리 보기를 지금의 설정으로 보여 주고, 입력한 글을 쓸 수 있는지 알린다. */
    const refresh = () => {
      for (const option of options) option.text = preview(option.value, current())
      custom.hidden = select.value !== CUSTOM
      const isValid = isValidText(key, input.value)
      input.setAttribute('aria-invalid', String(!isValid))
      message.className = isValid ? '' : 'invalid'
      message.textContent = isValid
        ? `이렇게 보입니다: ${preview(input.value, current())}`
        : explainInvalid(key)
    }
    const applyInput = () => {
      const isChanged = input.value !== current()[key]
      if (isChanged && isValidText(key, input.value)) choose({ [key]: input.value })
    }

    select.addEventListener('change', () => {
      if (select.value !== CUSTOM) choose({ [key]: select.value })
      // 지금 쓰는 형식에서 고쳐 쓸 수 있게 한다.
      input.value = current()[key]
      refresh()
      if (select.value === CUSTOM) input.focus()
    })
    input.addEventListener('input', refresh)
    input.addEventListener('blur', () => {
      // Esc로 닫으면 입력하던 것을 버린다.
      if (dom.open) applyInput()
    })
    input.addEventListener('keydown', (event) => {
      // 한글을 조합하는 중의 Enter는 글자를 확정하는 것이다.
      if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) applyInput()
    })

    const value = current()[key]
    select.value = presets.includes(value) ? value : CUSTOM
    input.value = value
    refresh()
    refreshRows.push(refresh)
  }

  const pairSelect = addSelect(dom, 'settings-pairStyle', '이어진 두 개').select
  const pairOptions = PAIR_STYLES.map((style) => new Option('', style))
  pairSelect.append(...pairOptions)
  const refreshPair = () => {
    for (const option of pairOptions) {
      const pairStyle = option.value as PairStyle
      const shown = previewReference(['s1', 's2'], { ...current(), pairStyle })
      option.text = `${PAIR_STYLE_NAMES[pairStyle]} ${shown}`
    }
  }
  pairSelect.value = current().pairStyle
  refreshPair()
  refreshRows.push(refreshPair)
  pairSelect.addEventListener('change', () => choose({ pairStyle: pairSelect.value as PairStyle }))

  schemeSelect.addEventListener('change', () => {
    choose({ labelScheme: schemeSelect.value as LabelScheme })
  })

  const help = document.createElement('p')
  help.textContent =
    '직접 입력할 때 {n}은 예문 번호로, {s}는 하위 예문 기호로 바뀝니다. 예를 들어 ({n}-{s})는 (1-가)가 됩니다. Enter를 누르거나 입력 칸을 벗어나면 문서에 적용됩니다.'
  const buttons = document.createElement('div')
  buttons.className = 'settings-buttons'
  const closeButton = document.createElement('button')
  closeButton.type = 'button'
  closeButton.textContent = '닫기'
  closeButton.addEventListener('click', () => modal.close())
  buttons.append(closeButton)
  dom.append(help, buttons)

  const modal = openModal(dom, () => {
    if (!editor.isDestroyed) editor.view.focus()
  })
  schemeSelect.focus()
}

function addSelect(dom: HTMLElement, id: string, name: string) {
  const row = document.createElement('div')
  row.className = 'settings-row'
  const label = document.createElement('label')
  label.htmlFor = id
  label.textContent = name
  const select = document.createElement('select')
  select.id = id
  row.append(label, select)
  dom.append(row)
  return { row, select }
}
