import type { Editor } from '@tiptap/core'
import { getLabel, LABEL_SCHEMES, type LabelScheme } from '../numbering/label'
import { applyFormat, type NumberingSettings } from '../numbering/numbering'
import { isValidFormat, REQUIRED_TOKENS, type FormatKey } from '../numbering/settings'
import { getNumberingSettings, setNumberingSettings } from './exampleNumbering'
import { openModal } from './modalDialog'

const SCHEME_NAMES: Record<LabelScheme, string> = {
  syllable: '가나다',
  consonant: '자음',
  roman: '로마자',
}

/** 형식을 고르는 줄. 보기에 없는 형식은 직접 입력한다. */
const FORMAT_ROWS: readonly { key: FormatKey; name: string; presets: readonly string[] }[] = [
  { key: 'exampleFormat', name: '예문 번호', presets: ['({n})', '[{n}]', '{n}.'] },
  { key: 'subExampleFormat', name: '하위 예문 기호', presets: ['{s}.', '{s})', '({s})'] },
  { key: 'exampleReferenceFormat', name: '예문 참조', presets: ['({n})', '[{n}]'] },
  {
    key: 'subExampleReferenceFormat',
    name: '하위 예문 참조',
    presets: ['({n}{s})', '({n}){s}', '({n}-{s})'],
  },
]

/** 목록에서 [직접 입력]을 나타내는 값. 번호나 기호가 없어서 형식과 겹치지 않는다. */
const CUSTOM = 'custom'

const MISSING_REASONS = {
  '{n}': '{n}이 없어서 적용할 수 없습니다. 예문 번호가 들어갈 자리에 {n}을 넣어 주세요.',
  '{s}': '{s}가 없어서 적용할 수 없습니다. 하위 예문 기호가 들어갈 자리에 {s}를 넣어 주세요.',
}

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

  const refreshRows = FORMAT_ROWS.map(({ key, name, presets }) => {
    const { row, select } = addSelect(dom, `settings-${key}`, name)
    const options = presets.map((preset) => new Option('', preset))
    select.append(...options, new Option('직접 입력', CUSTOM))

    const custom = document.createElement('div')
    custom.className = 'settings-custom'
    const input = document.createElement('input')
    input.type = 'text'
    input.autocomplete = 'off'
    input.spellcheck = false
    input.setAttribute('aria-label', `${name} 형식 직접 입력`)
    const message = document.createElement('p')
    message.id = `settings-${key}-message`
    message.setAttribute('role', 'status')
    input.setAttribute('aria-describedby', message.id)
    custom.append(input, message)
    row.append(custom)

    const preview = (format: string) =>
      applyFormat(format, 1, key.startsWith('sub') ? getLabel(current().labelScheme, 1) : undefined)

    /** 보기와 미리 보기를 지금의 기호 체계로 보여 주고, 입력한 형식을 쓸 수 있는지 알린다. */
    const refresh = () => {
      for (const option of options) option.text = preview(option.value)
      custom.hidden = select.value !== CUSTOM
      const isValid = isValidFormat(key, input.value)
      input.setAttribute('aria-invalid', String(!isValid))
      message.className = isValid ? '' : 'invalid'
      message.textContent = isValid
        ? `이렇게 보입니다: ${preview(input.value)}`
        : MISSING_REASONS[REQUIRED_TOKENS[key]]
    }
    const applyInput = () => {
      const isChanged = input.value !== current()[key]
      if (isChanged && isValidFormat(key, input.value)) choose({ [key]: input.value })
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

    const format = current()[key]
    select.value = presets.includes(format) ? format : CUSTOM
    input.value = format
    refresh()
    return refresh
  })

  schemeSelect.addEventListener('change', () => {
    choose({ labelScheme: schemeSelect.value as LabelScheme })
    for (const refresh of refreshRows) refresh()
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
