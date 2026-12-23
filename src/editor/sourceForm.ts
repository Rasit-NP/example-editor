import { formatSource, type TextRun } from '../bibliography/format'
import {
  findMissing,
  findNameless,
  isPeopleField,
  isRequired,
  pickValues,
  SOURCE_TYPES,
  type PeopleField,
  type Person,
  type Source,
  type SourceField,
  type SourceType,
  type SourceValues,
  type TextField,
} from '../bibliography/source'
import { createId } from './exampleIds'

interface SourceFormOptions {
  /** 고칠 문헌. 새로 넣을 때는 null이다. */
  source: Source | null
  /** 새로 넣을 때 처음에 골라 둘 종류 */
  initialType: SourceType
  /** 꼭 필요한 칸을 모두 채우고 [추가]나 [고치기]를 눌렀을 때 부른다. */
  onSave: (source: Source) => void
  onRemove: () => void
  onCancel: () => void
}

export interface SourceForm {
  dom: HTMLFormElement
  /** 목록에 넣지 않은 것이 있는지. 닫으면 사라진다. */
  isChanged: () => boolean
  /** 쓰던 칸에 초점을 둔다. 처음이면 가장 먼저 쓸 칸이다. */
  focus: () => void
}

const FIELD_NAMES: Readonly<Record<SourceField, string>> = {
  authors: '저자',
  year: '연도',
  title: '제목',
  journal: '학술지',
  volume: '권과 호',
  society: '학회',
  pages: '쪽',
  degree: '학위',
  university: '대학교',
  editors: '엮은이',
  bookTitle: '책 제목',
  translator: '옮긴이',
  place: '출판지',
  publisher: '출판사',
  url: '주소',
  accessed: '검색일',
}

const EXAMPLES: Partial<Record<TextField, string>> = {
  volume: '예: 81 또는 57:1',
  pages: '예: 145-189',
}

const DEGREE_NAMES = { doctor: '박사', master: '석사' }

const EMPTY_PREVIEW = '칸을 채우면 목록에 보일 모습이 여기에 나옵니다.'
const NAMELESS_REASON =
  '성을 비우고 이름만 쓴 사람이 있습니다. 기관처럼 성이 따로 없으면 성 칸에 써 주세요.'
const BAD_DATE_REASON = '검색일을 연도, 월, 일까지 모두 쓰거나 비워 주세요.'

/**
 * 문헌의 칸을 채우는 화면을 만든다. 종류에 필요한 칸만 보여 주고, 목록에 보일 모습을 바로 보여 준다.
 * 쓰는 동안에는 칸을 다시 만들지 않으므로 한글 조합이 끊기지 않는다.
 */
export function createSourceForm(options: SourceFormOptions): SourceForm {
  const { source } = options
  let type = source?.type ?? options.initialType
  // 종류를 바꿔도 쓴 값이 남게, 지금 보이지 않는 칸의 값도 모두 들고 있는다.
  const texts: Partial<Record<TextField, string>> = {}
  const people: Record<PeopleField, Person[]> = {
    authors: copyPeople(source?.authors),
    editors: copyPeople(source?.editors),
  }
  for (const field of source ? SOURCE_TYPES[source.type].fields : []) {
    if (!isPeopleField(field)) texts[field] = source![field]
  }
  const values = (): SourceValues => ({ ...texts, ...people })

  const dom = document.createElement('form')
  dom.className = 'source-form'
  dom.noValidate = true
  dom.autocomplete = 'off'

  const content = document.createElement('div')
  content.className = 'source-form-content'
  const fields = document.createElement('div')
  const typeSelect = createTypeSelect(type)
  content.append(createRow('source-type', '종류', typeSelect), fields)

  const preview = document.createElement('div')
  preview.className = 'source-preview'
  const previewTitle = document.createElement('p')
  previewTitle.textContent = '목록에 보일 모습'
  const previewText = document.createElement('p')
  preview.append(previewTitle, previewText)

  const message = document.createElement('p')
  message.className = 'source-message'
  message.setAttribute('role', 'alert')

  const buttons = document.createElement('div')
  buttons.className = 'source-buttons'
  const submit = createButton(source ? '고치기' : '추가')
  submit.type = 'submit'
  submit.className = 'primary'
  buttons.append(submit, createButton('취소', options.onCancel))
  if (source) {
    const remove = createButton('지우기', options.onRemove)
    remove.className = 'danger'
    buttons.append(remove)
  }
  dom.append(content, preview, message, buttons)

  /** 넣을 수 없는 까닭을 알린 다음에는 칸을 고칠 때마다 다시 본다. */
  let isChecked = false
  const update = () => {
    const runs = formatSource(type, values())
    previewText.className = runs.length > 0 ? '' : 'empty'
    previewText.replaceChildren(...(runs.length > 0 ? renderRuns(runs) : [EMPTY_PREVIEW]))
    if (isChecked) showProblems()
  }

  /** 넣을 수 없는 까닭을 알리고, 고쳐야 할 칸을 표시해 돌려준다. */
  const showProblems = (): HTMLInputElement[] => {
    const missing = findMissing(type, values())
    const nameless = findNameless(type, values())
    const inputs = [...fields.querySelectorAll('input')]
    const wrong = inputs.filter((input) => {
      const field = input.dataset.field as SourceField
      if (input.validity.badInput) return true
      if (!isPeopleField(field)) return missing.includes(field)
      const index = Number(input.dataset.index)
      if (input.dataset.part !== 'name') return false
      if (missing.includes(field)) return index === 0
      const person = people[field][index]!
      return nameless.includes(field) && person.name.trim() === '' && person.given.trim() !== ''
    })
    for (const input of inputs) input.setAttribute('aria-invalid', String(wrong.includes(input)))

    const reasons: string[] = []
    if (missing.length > 0) {
      const names = missing.map((field) => getFieldName(type, field)).join(', ')
      reasons.push(`꼭 필요한 칸이 비어 있습니다: ${names}`)
    }
    if (nameless.length > 0) reasons.push(NAMELESS_REASON)
    if (inputs.some((input) => input.validity.badInput)) reasons.push(BAD_DATE_REASON)
    const text = reasons.join('\n')
    if (message.textContent !== text) message.textContent = text
    return wrong
  }

  const renderFields = () => {
    fields.replaceChildren(
      ...SOURCE_TYPES[type].fields.map((field) =>
        isPeopleField(field) ? createPeopleRow(field) : createTextRow(field),
      ),
    )
    update()
  }

  const createTextRow = (field: TextField): HTMLElement => {
    const id = `source-${field}`
    const name = getFieldName(type, field)
    if (field === 'degree') {
      const select = document.createElement('select')
      select.append(new Option('고르지 않음', ''))
      for (const [value, label] of Object.entries(DEGREE_NAMES)) {
        select.append(new Option(label, value))
      }
      select.value = texts.degree ?? ''
      select.addEventListener('change', () => {
        texts.degree = select.value
        update()
      })
      return createRow(id, name, select)
    }
    const input = createInput(field)
    if (field === 'accessed') {
      input.type = 'date'
      // 연도에 네 자리까지만 쓰게 한다.
      input.max = '9999-12-31'
    }
    input.placeholder = EXAMPLES[field] ?? ''
    input.value = texts[field] ?? ''
    input.addEventListener('input', () => {
      texts[field] = input.value
      update()
    })
    const isNeeded = isRequired(type, field)
    if (isNeeded) input.setAttribute('aria-required', 'true')
    return createRow(id, name, input, isNeeded)
  }

  /** 사람마다 한 줄씩 쓴다. 국내 문헌은 이름 한 칸, 외국 문헌은 성과 이름 두 칸이다. */
  const createPeopleRow = (field: PeopleField): HTMLElement => {
    const { isForeign } = SOURCE_TYPES[type]
    const name = getFieldName(type, field)
    const row = document.createElement('div')
    row.className = 'source-row'
    row.setAttribute('role', 'group')
    const title = document.createElement('span')
    title.id = `source-${field}-title`
    title.append(...createFieldTitle(name, isRequired(type, field)))
    row.setAttribute('aria-labelledby', title.id)
    const list = document.createElement('div')
    list.className = 'source-people'
    row.append(title, list)

    const render = (focusIndex?: number) => {
      const lines = people[field].map((person, index) => {
        const line = document.createElement('div')
        line.className = 'source-person'
        const addPart = (part: keyof Person, label: string) => {
          const input = createInput(field)
          input.dataset.part = part
          input.dataset.index = String(index)
          input.setAttribute('aria-label', `${name} ${index + 1} ${label}`)
          if (isForeign) input.placeholder = label
          input.value = person[part]
          input.addEventListener('input', () => {
            person[part] = input.value
            update()
          })
          line.append(input)
        }
        addPart('name', isForeign ? '성' : '이름')
        if (isForeign) addPart('given', '이름')
        if (people[field].length > 1) {
          const remove = createButton('빼기', () => {
            people[field].splice(index, 1)
            render(Math.max(index - 1, 0))
            update()
          })
          remove.setAttribute('aria-label', `${name} ${index + 1} 빼기`)
          line.append(remove)
        }
        return line
      })
      const add = createButton(`${name} 더하기`, () => {
        people[field].push({ name: '', given: '' })
        render(people[field].length - 1)
        update()
      })
      list.replaceChildren(...lines, add)
      if (focusIndex !== undefined) lines[focusIndex]?.querySelector('input')?.focus()
    }
    render()
    return row
  }

  typeSelect.addEventListener('change', () => {
    type = typeSelect.value as SourceType
    renderFields()
  })
  dom.addEventListener('submit', (event) => {
    event.preventDefault()
    isChecked = true
    const [wrong] = showProblems()
    if (wrong) wrong.focus()
    else options.onSave({ id: source?.id ?? createId(), type, ...pickValues(type, values()) })
  })
  let lastFocused: HTMLElement | null = null
  dom.addEventListener('focusin', ({ target }) => {
    if (target instanceof HTMLElement) lastFocused = target
  })
  renderFields()

  return {
    dom,
    isChanged: () => {
      if (source) {
        if (type !== source.type) return true
        const [before, after] = [source, values()].map((one) => pickValues(type, one))
        return JSON.stringify(before) !== JSON.stringify(after)
      }
      // 다른 종류의 칸에 쓴 것도 잃지 않게 본다.
      const everyone = [...people.authors, ...people.editors].flatMap(({ name, given }) => [
        name,
        given,
      ])
      return [...Object.values(texts), ...everyone].some((text) => text.trim() !== '')
    },
    focus: () => {
      if (lastFocused && dom.contains(lastFocused)) lastFocused.focus()
      else (source ? fields.querySelector('input')! : typeSelect).focus()
    },
  }
}

/** 문헌을 글자 모양까지 화면에 보여 줄 요소로 바꾼다. */
export function renderRuns(runs: readonly TextRun[]): (Node | string)[] {
  return runs.map(({ text, italic }) => {
    if (!italic) return text
    const element = document.createElement('i')
    element.textContent = text
    return element
  })
}

function copyPeople(people: readonly Person[] = []): Person[] {
  return people.length > 0 ? people.map((person) => ({ ...person })) : [{ name: '', given: '' }]
}

function getFieldName(type: SourceType, field: SourceField): string {
  if (field === 'authors' && type === 'database') return '저자(기관)'
  const isInBook = type === 'chapter' || type === 'foreignChapter'
  if (field === 'title' && isInBook) return '글 제목'
  return FIELD_NAMES[field]
}

function createTypeSelect(type: SourceType): HTMLSelectElement {
  const select = document.createElement('select')
  for (const [label, isForeign] of [
    ['국내', false],
    ['외국', true],
  ] as const) {
    const group = document.createElement('optgroup')
    group.label = label
    for (const [value, info] of Object.entries(SOURCE_TYPES)) {
      if (info.isForeign === isForeign) group.append(new Option(`${label} ${info.name}`, value))
    }
    select.append(group)
  }
  select.value = type
  return select
}

function createInput(field: SourceField): HTMLInputElement {
  const input = document.createElement('input')
  input.type = 'text'
  input.autocomplete = 'off'
  input.spellcheck = false
  input.dataset.field = field
  return input
}

function createRow(id: string, name: string, control: HTMLElement, isNeeded = false): HTMLElement {
  const row = document.createElement('div')
  row.className = 'source-row'
  const label = document.createElement('label')
  label.htmlFor = id
  label.append(...createFieldTitle(name, isNeeded))
  control.id = id
  row.append(label, control)
  return row
}

function createFieldTitle(name: string, isNeeded: boolean): (Node | string)[] {
  if (!isNeeded) return [name]
  const mark = document.createElement('small')
  mark.textContent = '필수'
  return [name, ' ', mark]
}

function createButton(label: string, onClick?: () => void): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = label
  if (onClick) button.addEventListener('click', onClick)
  return button
}
