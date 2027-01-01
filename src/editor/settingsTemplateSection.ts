import { formatSource } from '../bibliography/format'
import { getTemplate, withTemplate } from '../bibliography/settings'
import {
  getFieldName,
  SOURCE_TYPES,
  type SourceType,
  type SourceValues,
} from '../bibliography/source'
import {
  DEFAULT_TEMPLATES,
  findTemplateProblem,
  type TemplateProblem,
} from '../bibliography/template'
import { createButton } from './elements'
import { addRow, createHelp, createMessage, isEnter, type RowContext } from './settingsRows'
import { createTypeSelect, renderRuns } from './sourceForm'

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

/** 문헌의 종류를 고르고 그 종류의 틀을 고치는 갈래 */
export function createTemplateSection({ current, choose, isOpen }: RowContext): HTMLElement {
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
