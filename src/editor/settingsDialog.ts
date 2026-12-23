import type { Editor } from '@tiptap/core'
import { resolveCitation, toCitableSources, type CitedSource } from '../bibliography/citation'
import { formatSource } from '../bibliography/format'
import {
  getTemplate,
  isValidCitationText,
  withTemplate,
  type CitationSettingKey,
} from '../bibliography/settings'
import {
  getFieldName,
  SOURCE_TYPES,
  type Source,
  type SourceType,
  type SourceValues,
} from '../bibliography/source'
import {
  DEFAULT_TEMPLATES,
  findTemplateProblem,
  type TemplateProblem,
} from '../bibliography/template'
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
import type { DocumentSettings } from '../storage/documentSettings'
import { getDocumentSettings, setDocumentSettings } from './documentContent'
import { openModal } from './modalDialog'
import { createTypeSelect, renderRuns } from './sourceForm'

const SCHEME_NAMES: Record<LabelScheme, string> = {
  syllable: '가나다',
  consonant: '자음',
  roman: '로마자',
}

/** 글을 고르는 줄. 보기에 없는 것은 직접 입력한다. */
interface TextRow {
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

/** 미리 보기에 쓰는 문헌. 저자, 연도, 외국 문헌인지만 다르다. */
const CITATION_SAMPLES: readonly Source[] = (
  [
    ['김철수', '2010'],
    ['이영희', '2015'],
    ['김철수 이영희', '2010'],
    ['김철수 이영희 박민수', '2010'],
    ['Coleman Kay', '1981'],
    ['Coleman Kay Smith', '1981'],
  ] as const
).map(([names, year]) => ({
  id: names,
  type: names.startsWith('C') ? 'foreignBook' : 'book',
  authors: names.split(' ').map((name) => ({ name, given: '' })),
  year,
  title: names,
}))

function citationRow(
  key: CitationSettingKey,
  name: string,
  presets: readonly string[],
  cited: readonly CitedSource[],
): TextRow {
  const write: TextRow['write'] = ({ numbering, bibliography }, value) => {
    const citation = { ...bibliography.citation, [key]: value }
    return { numbering, bibliography: { ...bibliography, citation } }
  }
  return {
    key,
    name,
    presets,
    read: ({ bibliography }) => bibliography.citation[key],
    write,
    preview: (value, settings) => {
      const { bibliography } = write(settings, value)
      const citable = toCitableSources(CITATION_SAMPLES, new Set(), bibliography)
      return resolveCitation(citable, cited, 'parenthetical').text
    },
    explainInvalid: (value) => (isValidCitationText(key, value) ? null : EMPTY_REASON),
  }
}

const cite = (sourceId: string, pages = ''): CitedSource => ({ sourceId, pages })

const CITATION_ROWS: readonly TextRow[] = [
  citationRow('authorYearJoiner', '저자와 연도 사이', [' ', ', '], [cite('김철수')]),
  citationRow('pagesJoiner', '쪽수 앞', [': ', ':', ', '], [cite('김철수', '35')]),
  citationRow('sourceJoiner', '여러 문헌 사이', [', ', '; '], [cite('김철수'), cite('이영희')]),
  citationRow('domesticAuthorJoiner', '국내 저자 사이', ['·', ', '], [cite('김철수 이영희')]),
  citationRow('domesticOthers', '국내 저자 셋 이상', ['외', '등'], [cite('김철수 이영희 박민수')]),
  citationRow('foreignAuthorJoiner', '외국 저자 사이', [' & ', ' and '], [cite('Coleman Kay')]),
  citationRow('foreignOthers', '외국 저자 셋 이상', ['et al.', '외'], [cite('Coleman Kay Smith')]),
]

const PAIR_STYLE_NAMES: Record<PairStyle, string> = { list: '묶음', range: '범위' }

/** 목록에서 [직접 입력]을 나타내는 값. 보기에 있는 어떤 글과도 다르다. */
const CUSTOM = 'custom'

/** 틀이 어떻게 보이는지 보여 줄 문헌. 종류마다 모든 칸을 채운다. */
function createTemplateSample(type: SourceType): SourceValues {
  const isInBook = type === 'chapter' || type === 'foreignChapter'
  if (SOURCE_TYPES[type].isForeign) {
    return {
      authors: [
        { name: 'Coleman', given: 'Linda' },
        { name: 'Kay', given: 'Paul' },
      ],
      year: '1981',
      title: isInBook ? 'Chapter Title' : 'Title',
      journal: 'Language',
      volume: '57:1',
      pages: '26-44',
      degree: 'doctor',
      university: 'Harvard University',
      editors: [{ name: 'Smith', given: 'John' }],
      bookTitle: 'Book Title',
      place: 'Oxford',
      publisher: 'Oxford University Press',
    }
  }
  const isDatabase = type === 'database'
  return {
    authors: isDatabase
      ? [{ name: '국립국어원', given: '' }]
      : [
          { name: '김철수', given: '' },
          { name: '이영희', given: '' },
        ],
    year: '2010',
    title: isDatabase ? '표준국어대사전' : isInBook ? '글 제목' : '제목',
    journal: '국어학',
    volume: '81',
    society: '국어학회',
    pages: '145-189',
    degree: 'doctor',
    university: '한국대학교',
    editors: [{ name: '박민수', given: '' }],
    bookTitle: '책 제목',
    translator: '최지우',
    publisher: '출판사',
    url: 'https://stdict.korean.go.kr',
    accessed: '2026-12-23',
  }
}

function explainTemplate(problem: TemplateProblem, type: SourceType): string {
  switch (problem.kind) {
    case 'brace':
      return '중괄호의 짝이 맞지 않아서 적용할 수 없습니다. 칸의 이름을 {와 }로 감싸 주세요.'
    case 'unknown': {
      const { isForeign, name } = SOURCE_TYPES[type]
      return `{${problem.name}}: ${isForeign ? '외국' : '국내'} ${name}에 없는 칸이라서 적용할 수 없습니다. 위에 있는 칸만 쓸 수 있습니다.`
    }
    case 'missing':
      return `{${problem.name}} 칸이 없어서 적용할 수 없습니다. 저자와 제목은 꼭 넣어 주세요.`
  }
}

/** 설정 창의 한 갈래 */
interface Section {
  name: string
  /** 갈래의 내용. 처음에 초점을 둘 요소가 맨 앞에 온다. */
  dom: HTMLElement
}

/**
 * 표기 설정을 바꾸는 창을 띄운다. 바꾸면 문서에 바로 반영하고 `onChoose`로 새 설정을 알린다.
 * 직접 입력하는 형식은 쓰다 만 것이 반영되지 않게, Enter를 누르거나 칸을 벗어날 때 반영한다.
 */
export function openSettingsDialog(
  editor: Editor,
  onChoose?: (settings: Readonly<DocumentSettings>) => void,
) {
  const current = () => getDocumentSettings(editor.state)
  /** 보기의 미리 보기는 다른 설정에도 따르므로, 하나를 바꾸면 모두 다시 보여 준다. */
  const refreshers: (() => void)[] = []
  const choose = (settings: DocumentSettings) => {
    setDocumentSettings(editor, settings)
    onChoose?.(current())
    for (const refresh of refreshers) refresh()
  }

  const dom = document.createElement('dialog')
  dom.className = 'settings-dialog tabbed-dialog'
  const title = document.createElement('h2')
  title.id = 'settings-title'
  title.textContent = '설정'
  dom.setAttribute('aria-labelledby', title.id)

  const context: RowContext = {
    current,
    choose,
    // Esc로 닫으면 입력하던 것을 버린다.
    isOpen: () => dom.open,
    onRefresh: (refresh) => refreshers.push(refresh),
  }
  const { tabs, content } = createTabs([
    { name: '예문과 참조', dom: createNumberingSection(context) },
    { name: '본문 인용', dom: createCitationSection(context) },
    { name: '참고문헌 목록', dom: createTemplateSection(context) },
  ])

  const buttons = document.createElement('div')
  buttons.className = 'settings-buttons'
  const closeButton = createButton('닫기', () => modal.close())
  buttons.append(closeButton)
  dom.append(title, tabs, content, buttons)

  const modal = openModal(dom, () => {
    if (!editor.isDestroyed) editor.view.focus()
  })
  content.querySelector('select')?.focus()
}

/** 설정의 줄이 창과 주고받는 것 */
interface RowContext {
  current: () => DocumentSettings
  choose: (settings: DocumentSettings) => void
  isOpen: () => boolean
  onRefresh: (refresh: () => void) => void
}

/** 갈래의 이름을 늘어놓고, 고른 갈래 하나만 보여 준다. ←, →로도 옮긴다. */
function createTabs(sections: readonly Section[]): { tabs: HTMLElement; content: HTMLElement } {
  const tabs = document.createElement('div')
  tabs.className = 'settings-tabs'
  tabs.setAttribute('role', 'tablist')
  const content = document.createElement('div')
  content.className = 'settings-content'

  const buttons = sections.map(({ name, dom }, index) => {
    const button = createButton(name, () => select(index))
    button.id = `settings-tab-${index}`
    button.setAttribute('role', 'tab')
    dom.id = `settings-panel-${index}`
    dom.setAttribute('role', 'tabpanel')
    dom.setAttribute('aria-labelledby', button.id)
    button.setAttribute('aria-controls', dom.id)
    return button
  })
  const select = (selected: number) => {
    buttons.forEach((button, index) => {
      button.setAttribute('aria-selected', String(index === selected))
      button.tabIndex = index === selected ? 0 : -1
      sections[index]!.dom.hidden = index !== selected
    })
    content.scrollTop = 0
  }
  tabs.addEventListener('keydown', ({ key, target }) => {
    const step = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0
    const index = buttons.findIndex((button) => button === target)
    if (step === 0 || index < 0) return
    const next = (index + step + buttons.length) % buttons.length
    select(next)
    buttons[next]!.focus()
  })
  tabs.append(...buttons)
  content.append(...sections.map(({ dom }) => dom))
  select(0)
  return { tabs, content }
}

function createNumberingSection(context: RowContext): HTMLElement {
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

function createCitationSection(context: RowContext): HTMLElement {
  const dom = document.createElement('section')
  for (const row of CITATION_ROWS) addTextRow(dom, row, context)
  dom.append(
    createHelp(
      '본문에 넣은 인용이 모두 바뀝니다. 직접 입력할 때는 띄어쓰기도 입력한 그대로 들어갑니다. 저자가 셋 이상일 때의 말은 첫 저자 뒤에 한 칸 띄어 붙습니다. Enter를 누르거나 입력 칸을 벗어나면 문서에 적용됩니다.',
    ),
    createHelp('참고문헌 목록에는 저자를 모두 적으므로 이 설정이 적용되지 않습니다.'),
  )
  return dom
}

/** 보기에서 고르거나 직접 입력하는 줄을 더한다. */
function addTextRow(
  dom: HTMLElement,
  { key, name, presets, read, write, preview, explainInvalid }: TextRow,
  { current, choose, isOpen, onRefresh }: RowContext,
) {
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

/** 문헌의 종류를 고르고 그 종류의 틀을 고치는 갈래 */
function createTemplateSection({ current, choose, isOpen }: RowContext): HTMLElement {
  const dom = document.createElement('section')
  let type: SourceType = 'book'

  const typeSelect = createTypeSelect(type)
  addRow(dom, 'settings-source-type', '문헌의 종류', typeSelect)

  const input = document.createElement('textarea')
  input.rows = 3
  input.autocomplete = 'off'
  input.spellcheck = false
  addRow(dom, 'settings-template', '목록의 틀', input)

  const fields = document.createElement('div')
  fields.className = 'template-fields'
  fields.setAttribute('role', 'group')
  fields.setAttribute('aria-label', '쓸 수 있는 칸')
  // 칸을 눌러도 초점과 커서가 틀에 남아서, 누른 자리에 들어간다.
  fields.addEventListener('mousedown', (event) => event.preventDefault())
  const resetButton = createButton('기본 모양으로', () => {
    input.value = DEFAULT_TEMPLATES[type]
    refresh()
    apply()
    input.focus()
  })
  const message = createMessage('settings-template-message', input)
  const custom = document.createElement('div')
  custom.className = 'settings-custom'
  custom.append(fields, message, resetButton)
  input.parentElement!.append(custom)

  /** 여러 줄로 붙여 넣어도 한 줄로 쓴다. */
  const readInput = () => input.value.replace(/\s*[\r\n]+\s*/g, ' ').trim()
  const refresh = () => {
    const template = readInput()
    const problem = findTemplateProblem(type, template)
    input.setAttribute('aria-invalid', String(problem !== null))
    message.className = problem ? 'invalid' : ''
    message.replaceChildren(
      ...(problem
        ? [explainTemplate(problem, type)]
        : [
            '이렇게 보입니다: ',
            ...renderRuns(formatSource(type, createTemplateSample(type), '', template)),
          ]),
    )
    resetButton.disabled = template === DEFAULT_TEMPLATES[type]
  }
  const apply = () => {
    const template = readInput()
    const { numbering, bibliography } = current()
    if (findTemplateProblem(type, template) || template === getTemplate(bibliography, type)) return
    choose({ numbering, bibliography: withTemplate(bibliography, type, template) })
  }
  const insertField = (name: string) => {
    input.focus()
    input.setRangeText(`{${name}}`, input.selectionStart, input.selectionEnd, 'end')
    refresh()
  }
  const showType = () => {
    input.value = getTemplate(current().bibliography, type)
    fields.replaceChildren(
      ...SOURCE_TYPES[type].fields.map((field) => {
        const name = getFieldName(type, field)
        const button = createButton(`{${name}}`, () => insertField(name))
        button.title = '커서가 있는 자리에 넣기'
        return button
      }),
    )
    refresh()
  }

  typeSelect.addEventListener('change', () => {
    type = typeSelect.value as SourceType
    showType()
  })
  input.addEventListener('input', refresh)
  input.addEventListener('blur', () => {
    if (isOpen()) apply()
  })
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return
    // 틀은 한 줄이라 줄을 바꾸지 않는다. 한글을 조합하는 중의 Enter는 글자를 확정하는 것이다.
    if (isEnter(event)) {
      event.preventDefault()
      apply()
    }
  })
  showType()

  dom.append(
    createHelp(
      '{저자}처럼 중괄호로 감싼 칸은 그 문헌의 내용으로 바뀌고, 나머지 글자는 그대로 나옵니다. 칸의 이름을 누르면 커서가 있는 자리에 들어갑니다. *{제목}*처럼 별표로 감싸면 기울임꼴이 됩니다.',
    ),
    createHelp(
      '문헌에서 비워 둔 칸은 앞뒤의 부호와 함께 빠집니다. Enter를 누르거나 입력 칸을 벗어나면 그 종류의 모든 문헌에 적용됩니다.',
    ),
  )
  return dom
}

/** 한글을 조합하는 중에 글자를 확정하는 Enter는 아니다. */
function isEnter(event: KeyboardEvent): boolean {
  return event.key === 'Enter' && !event.isComposing && event.keyCode !== 229
}

/** 입력 칸 아래에서 미리 보기나 쓸 수 없는 까닭을 알리는 글 */
function createMessage(id: string, input: HTMLElement): HTMLElement {
  const message = document.createElement('p')
  message.id = id
  message.setAttribute('role', 'status')
  input.setAttribute('aria-describedby', id)
  return message
}

function createHelp(text: string): HTMLElement {
  const help = document.createElement('p')
  help.textContent = text
  return help
}

function createButton(label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = label
  button.addEventListener('click', onClick)
  return button
}

function addSelect(dom: HTMLElement, id: string, name: string) {
  const select = document.createElement('select')
  return { row: addRow(dom, id, name, select), select }
}

function addRow(dom: HTMLElement, id: string, name: string, control: HTMLElement): HTMLElement {
  const row = document.createElement('div')
  row.className = 'settings-row'
  const label = document.createElement('label')
  label.htmlFor = id
  label.textContent = name
  control.id = id
  row.append(label, control)
  dom.append(row)
  return row
}
