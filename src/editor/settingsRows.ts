import type { CitationSettingKey } from '../bibliography/settings'
import type { FormatKey, JoinerKey } from '../numbering/settings'
import type { DocumentSettings } from '../storage/documentSettings'
import { isDuringComposition } from './composition'
import { createTextInput, withFieldIcon } from './elements'

/** 설정의 줄이 창과 주고받는 것 */
export interface RowContext {
  current: () => DocumentSettings
  choose: (settings: DocumentSettings) => void
  isOpen: () => boolean
  onRefresh: (refresh: () => void) => void
}

/** 글을 고르는 줄. 보기에 없는 것은 직접 입력한다. */
export interface TextRow {
  key: FormatKey | JoinerKey | CitationSettingKey
  name: string
  presets: readonly string[]
  read: (settings: DocumentSettings) => string
  /** 이 글로 바꾼 설정 */
  write: (settings: DocumentSettings, value: string) => DocumentSettings
  /** 이 글을 쓰면 어떻게 보이는지 */
  preview: (value: string, settings: DocumentSettings) => string
  /** 쓸 수 없는 글이면 그 까닭. 쓸 수 있으면 null이다. */
  explainInvalid: (value: string) => string | null
}

export const EMPTY_REASON = '비워 둘 수 없습니다. 넣을 글이나 기호를 입력해 주세요.'

/** 목록에서 [직접 입력]을 나타내는 값. 보기에 있는 어떤 글과도 다르다. */
const CUSTOM = 'custom'

/** 보기에서 고르거나 직접 입력하는 줄을 더한다. */
export function addTextRow(
  dom: HTMLElement,
  { key, name, presets, read, write, preview, explainInvalid }: TextRow,
  { current, choose, isOpen, onRefresh }: RowContext,
) {
  const { row, select } = addSelect(dom, `settings-${key}`, name)
  const options = presets.map((preset) => new Option('', preset))
  select.append(...options, new Option('직접 입력', CUSTOM))

  const custom = document.createElement('div')
  custom.className = 'settings-custom'
  const input = createTextInput()
  input.setAttribute('aria-label', `${name} 직접 입력`)
  const message = createMessage(`settings-${key}-message`, input)
  custom.append(input, message)
  row.append(custom)

  /** 보기와 미리 보기를 지금의 설정으로 보여 주고, 입력한 글을 쓸 수 있는지 알린다. */
  const refresh = () => {
    for (const option of options) option.text = preview(option.value, current())
    custom.hidden = select.value !== CUSTOM
    const reason = explainInvalid(input.value)
    input.setAttribute('aria-invalid', String(reason !== null))
    message.className = reason === null ? '' : 'invalid'
    message.textContent = reason ?? `이렇게 보입니다: ${preview(input.value, current())}`
  }
  const applyInput = () => {
    const isChanged = input.value !== read(current())
    if (isChanged && explainInvalid(input.value) === null) choose(write(current(), input.value))
  }

  select.addEventListener('change', () => {
    if (select.value !== CUSTOM) choose(write(current(), select.value))
    // 지금 쓰는 형식에서 고쳐 쓸 수 있게 한다.
    input.value = read(current())
    refresh()
    if (select.value === CUSTOM) input.focus()
  })
  input.addEventListener('input', refresh)
  input.addEventListener('blur', () => {
    if (isOpen()) applyInput()
  })
  input.addEventListener('keydown', (event) => {
    if (isEnter(event)) applyInput()
  })

  const value = read(current())
  select.value = presets.includes(value) ? value : CUSTOM
  input.value = value
  refresh()
  onRefresh(refresh)
}

/** 한글을 조합하는 중에 글자를 확정하는 Enter는 아니다. */
export function isEnter(event: KeyboardEvent): boolean {
  return event.key === 'Enter' && !isDuringComposition(event)
}

/** 입력 칸 아래에서 미리 보기나 쓸 수 없는 까닭을 알리는 글 */
export function createMessage(id: string, input: HTMLElement): HTMLElement {
  const message = document.createElement('p')
  message.id = id
  message.setAttribute('role', 'status')
  input.setAttribute('aria-describedby', id)
  return message
}

export function createHelp(text: string): HTMLElement {
  const help = document.createElement('p')
  help.textContent = text
  return help
}

export function addSelect(dom: HTMLElement, id: string, name: string) {
  const select = document.createElement('select')
  return { row: addRow(dom, id, name, select), select }
}

export function addRow(dom: HTMLElement, id: string, name: string, control: HTMLElement): HTMLElement {
  const row = document.createElement('div')
  row.className = 'settings-row'
  const label = document.createElement('label')
  label.htmlFor = id
  label.textContent = name
  control.id = id
  row.append(label, control instanceof HTMLSelectElement ? withFieldIcon(control) : control)
  dom.append(row)
  return row
}
