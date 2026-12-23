import type { CitationStyle } from '../bibliography/citation'
import { formatSource } from '../bibliography/format'
import { sortSources } from '../bibliography/order'
import { filterSources } from '../bibliography/search'
import type { Source } from '../bibliography/source'
import { isCtrlK, revealRow, showAnchoredPopup, type Anchor } from './anchoredPopup'
import type { CitationAttrs } from './citation'
import { blockNativeUndo, isUndoOrRedo } from './nativeUndo'
import { renderRuns } from './sourceForm'

const MAX_HEIGHT = 440

const STYLE_NAMES: Readonly<Record<CitationStyle, string>> = {
  narrative: '문장 속',
  parenthetical: '괄호 속',
}

interface PopupOptions {
  /** 문서의 모든 문헌 */
  sources: readonly Source[]
  /** 저자와 연도가 같은 문헌을 구별하는 글자. 패널의 목록과 같게 보여 준다. */
  yearLabels: ReadonlyMap<string, string>
  /** 고치려고 열었으면 그 인용의 지금 값. 고른 채로 연다. */
  initial: CitationAttrs | null
  getAnchor: () => Anchor
  /** 넣으면 보일 글자 */
  describe: (attrs: CitationAttrs) => string
  onChoose: (attrs: CitationAttrs) => void
  /** Esc를 누르거나 목록 밖을 눌러 그냥 닫을 때 부른다. */
  onCancel: (by: 'escape' | 'outside') => void
}

export interface CitationPopup {
  focus: () => void
  destroy: () => void
}

/** 검색 칸과 문헌 목록, 고른 문헌의 쪽수, 인용의 모양을 고르는 창을 커서 옆에 띄운다. */
export function createCitationPopup(options: PopupOptions): CitationPopup {
  const { yearLabels, initial } = options
  const sources = sortSources(options.sources)

  const dom = document.createElement('div')
  dom.className = 'reference-popup citation-popup'
  dom.setAttribute('role', 'dialog')
  dom.setAttribute('aria-label', initial ? '인용 고치기' : '인용 넣기')

  const list = document.createElement('ul')
  list.id = 'citation-list'
  list.setAttribute('role', 'listbox')
  list.setAttribute('aria-label', '문헌 목록')
  list.setAttribute('aria-multiselectable', 'true')

  const input = createInput('저자, 연도, 제목으로 찾기')
  input.setAttribute('role', 'combobox')
  input.setAttribute('aria-label', '인용할 문헌 찾기')
  input.setAttribute('aria-autocomplete', 'list')
  input.setAttribute('aria-controls', list.id)

  /** 고른 문헌마다 쪽수를 쓰는 줄 */
  const pickedList = document.createElement('div')
  pickedList.className = 'citation-picked'

  const styles = document.createElement('div')
  styles.className = 'citation-styles'
  styles.setAttribute('role', 'radiogroup')
  styles.setAttribute('aria-label', '인용의 모양')
  let style: CitationStyle = initial?.style ?? 'narrative'
  for (const [value, name] of Object.entries(STYLE_NAMES)) {
    const label = document.createElement('label')
    const radio = document.createElement('input')
    radio.type = 'radio'
    radio.name = 'citation-style'
    radio.checked = value === style
    radio.addEventListener('change', () => {
      style = value as CitationStyle
      renderPreview()
    })
    label.append(radio, name)
    styles.append(label)
  }
  const submit = createButton(initial ? '고치기' : '넣기', () => choose())
  submit.className = 'primary'
  const keepHint = document.createElement('small')
  keepHint.id = 'citation-keep-hint'
  keepHint.textContent = 'Ctrl+Enter로 여러 문헌 담기'
  input.setAttribute('aria-describedby', keepHint.id)
  styles.append(keepHint, submit)

  const message = document.createElement('p')
  message.setAttribute('role', 'status')

  dom.append(input, list, pickedList, message, styles)

  let visible: readonly Source[] = []
  /** Ctrl이나 Shift로 고른 문헌. 고른 순서대로다. 검색어를 바꿔도 남는다. */
  let kept: readonly Source[] = []
  /** 검색하거나 ↑, ↓로 옮겨서 고른 하나. 옮기면 바뀌고, 넣을 때 `kept`의 뒤에 붙는다. */
  let candidate: Source | undefined
  /** 키보드로 옮겨 다니는 항목 */
  let active: Source | undefined
  /** Shift로 넓히는 범위의 시작과, 그때까지 고른 것 */
  let range: { start: Source; before: readonly Source[] } | undefined
  /** 검색 칸의 글 */
  let query = ''
  /** 문헌마다 쓴 쪽수. 고른 것에서 빠져도 다시 고르면 되돌아온다. */
  const pages = new Map<string, string>()
  for (const cited of initial?.cited ?? []) pages.set(cited.sourceId, cited.pages)
  const pickedRows = new Map<Source, HTMLElement>()

  const rows = new Map(
    sources.map((source, index) => [source, createRow(source, index, yearLabels)]),
  )
  list.append(...rows.values())

  /** 넣을 문헌 */
  const picked = (): readonly Source[] =>
    candidate && !kept.includes(candidate) ? [...kept, candidate] : kept

  const readAttrs = (): CitationAttrs => ({
    cited: picked().map(({ id }) => ({ sourceId: id, pages: pages.get(id)?.trim() ?? '' })),
    style,
  })

  /** 맞는 문헌이 없는 검색어를 쓴 채로 Enter를 눌러 다른 것이 들어가지 않게 한다. */
  const canChoose = () => visible.length > 0 && picked().length > 0

  const choose = () => {
    if (canChoose()) options.onChoose(readAttrs())
  }

  function renderPreview() {
    const isReady = canChoose()
    submit.disabled = !isReady
    message.textContent = isReady
      ? `이렇게 보입니다: ${options.describe(readAttrs())}`
      : '맞는 문헌이 없습니다.'
  }

  /** 고른 것과 그 쪽수 칸, 미리 보기를 화면에 보여 준다. */
  const render = (align: 'center' | 'nearest' = 'nearest') => {
    const all = picked()
    for (const [source, row] of rows) {
      row.setAttribute('aria-selected', String(all.includes(source)))
    }
    const row = active && rows.get(active)
    if (row) input.setAttribute('aria-activedescendant', row.id)
    else input.removeAttribute('aria-activedescendant')
    list.hidden = visible.length === 0
    input.setAttribute('aria-expanded', String(visible.length > 0))

    const shown = all.map(getPickedRow)
    // 쪽수를 쓰는 칸을 다시 넣으면 초점과 조합 중인 글을 잃으므로, 달라졌을 때만 바꾼다.
    const before = [...pickedList.children]
    if (shown.length !== before.length || shown.some((one, index) => one !== before[index])) {
      pickedList.replaceChildren(...shown)
    }
    // 하나뿐인 것은 빼지 않는다. 고른 것이 없으면 Enter로 넣을 것이 없다.
    for (const button of pickedList.querySelectorAll('button')) button.hidden = shown.length === 1
    renderPreview()
    if (row) revealRow(list, row, align)
  }

  const getPickedRow = (source: Source): HTMLElement => {
    const known = pickedRows.get(source)
    if (known) return known
    const row = document.createElement('div')
    const name = document.createElement('span')
    name.append(...renderSource(source, yearLabels))
    const field = createInput('쪽 (예: 35-37)')
    field.setAttribute('aria-label', `${name.textContent} 쪽수`)
    field.value = pages.get(source.id) ?? ''
    field.addEventListener('input', () => {
      pages.set(source.id, field.value)
      renderPreview()
    })
    const remove = createButton('빼기', () => {
      range = undefined
      setKept(picked().filter((one) => one !== source), active ?? source)
      input.focus({ preventScroll: true })
    })
    remove.setAttribute('aria-label', `${name.textContent} 빼기`)
    row.append(name, field, remove)
    pickedRows.set(source, row)
    return row
  }

  const applyQuery = () => {
    visible = filterSources(sources, query, yearLabels)
    const shown = new Set(visible)
    for (const [source, row] of rows) row.hidden = !shown.has(source)
    active = visible[0]
    // 이미 여럿을 고르는 중이면, 찾은 것만 더한다. 검색 칸을 비웠을 때 첫 문헌이 저절로 더해지지 않게 한다.
    candidate = kept.length === 0 || query.trim() !== '' ? active : undefined
    range = undefined
    render('center')
  }

  /** 고른 것을 바꾼다. */
  const setKept = (next: readonly Source[], nextActive: Source) => {
    kept = next
    active = nextActive
    candidate = undefined
    render()
  }

  /** Ctrl+클릭: 고르거나 뺀다. 처음에 골라져 있던 것도 고른 것에 든다. */
  const toggle = (source: Source) => {
    const before = kept.length === 0 ? picked() : kept
    if (!before.includes(source)) setKept([...before, source], source)
    else if (before.length > 1) setKept(before.filter((one) => one !== source), source)
    else setKept(before, source)
    range = { start: source, before: kept }
  }

  /** Shift: 범위의 시작부터 `source`까지를 이미 고른 것에 더한다. */
  const extendTo = (source: Source) => {
    range ??= { start: active ?? source, before: kept }
    const { start, before } = range
    const from = visible.indexOf(start)
    const to = visible.indexOf(source)
    const between = visible.slice(Math.min(from, to), Math.max(from, to) + 1)
    if (to < from) between.reverse()
    setKept([...before, ...between.filter((one) => !before.includes(one))], source)
  }

  const move = (step: -1 | 1, isExtending: boolean) => {
    const next = active && visible[visible.indexOf(active) + step]
    if (!next) return
    if (isExtending) extendTo(next)
    else {
      active = candidate = next
      range = undefined
      render()
    }
  }

  /** Ctrl+Enter: 지금 문헌을 담거나, 이미 담은 것이면 뺀다. 다른 문헌을 찾게 검색 칸을 비운다. */
  const toggleKept = () => {
    const current = active
    if (!current) return
    kept = kept.includes(current) ? kept.filter((one) => one !== current) : [...kept, current]
    input.value = query = ''
    applyQuery()
    active = current
    // 모두 뺐으면 처음 열었을 때처럼 지금 문헌 하나를 고른 것으로 본다.
    if (kept.length === 0) candidate = current
    render('center')
  }

  input.addEventListener('input', () => {
    // 한글 조합이 끝날 때 같은 글로 다시 올 수 있다. 화살표로 고른 항목을 잃지 않게 한다.
    if (input.value === query) return
    query = input.value
    applyQuery()
  })

  dom.addEventListener('keydown', (event) => {
    if (isCtrlK(event, true) || isCtrlK(event, false) || isUndoOrRedo(event)) {
      event.preventDefault()
      return
    }
    if (event.key === 'Tab') {
      event.preventDefault()
      moveFocus(event.shiftKey ? -1 : 1)
      return
    }
    // 한글을 조합하는 중의 키는 입력기의 것이다. 조합이 끝난 뒤에 같은 키가 다시 온다.
    if (event.isComposing || event.keyCode === 229 || event.altKey || event.metaKey) return

    if (event.key === 'Escape') options.onCancel('escape')
    else if (event.key === 'Enter') {
      // 버튼에서는 그 버튼을 누른 것이다.
      if (event.target instanceof HTMLButtonElement) return
      if (!event.ctrlKey) choose()
      // 누르고 있으면 담았다 뺐다 하지 않게 한 번만 받는다.
      else if (!event.repeat) {
        // 쪽수를 쓰다가 누르면 쓰던 문헌이 빠지지 않게, 담지 않은 것이 있을 때만 담는다.
        if (event.target === input || (candidate && !kept.includes(candidate))) toggleKept()
        input.focus({ preventScroll: true })
      }
    } else if (event.target === input && !event.ctrlKey && event.key === 'ArrowUp') {
      move(-1, event.shiftKey)
    } else if (event.target === input && !event.ctrlKey && event.key === 'ArrowDown') {
      move(1, event.shiftKey)
    } else return
    event.preventDefault()
  })
  blockNativeUndo(dom)

  /** 초점이 창 밖으로 나가지 않게 차례대로 옮긴다. 모양을 고르는 단추는 고른 것 하나만 거친다. */
  const moveFocus = (step: -1 | 1) => {
    const stops = [
      ...dom.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
        'input[type="text"], input:checked, button',
      ),
    ].filter((one) => !one.disabled && !one.hidden)
    const index = stops.findIndex((one) => one === document.activeElement)
    const next = stops[(index + step + stops.length) % stops.length]
    next?.focus()
    if (next instanceof HTMLInputElement && next.type === 'text') next.select()
  }

  // 목록을 눌러도 초점이 검색 칸에 남게 한다.
  list.addEventListener('mousedown', (event) => {
    event.preventDefault()
    input.focus({ preventScroll: true })
  })
  // Ctrl+클릭은 고르거나 빼고, Shift+클릭은 범위를 고른다. 그냥 누르면 고른 것과 함께 바로 넣는다.
  list.addEventListener('click', (event) => {
    const source = [...rows].find(([, row]) => row.contains(event.target as Node))?.[0]
    if (!source) return
    if (event.shiftKey) extendTo(source)
    else if (event.ctrlKey || event.metaKey) toggle(source)
    else {
      candidate = source
      choose()
    }
  })

  const popup = showAnchoredPopup(dom, {
    maxHeight: MAX_HEIGHT,
    getAnchor: options.getAnchor,
    onPressOutside: () => options.onCancel('outside'),
  })
  applyQuery()
  const current = [...new Set(initial?.cited.map(({ sourceId }) => sourceId))].flatMap(
    (id) => sources.find((source) => source.id === id) ?? [],
  )
  if (current.length > 0) {
    // 하나만 가리키던 인용은 다른 문헌을 찾으면 바뀐다. 여럿이면 고른 것을 남긴다.
    active = current.at(-1)
    kept = current.length > 1 ? current : []
    candidate = current.length > 1 ? undefined : active
    render('center')
  }

  return { focus: () => input.focus({ preventScroll: true }), destroy: popup.destroy }
}

/** 인용 목록을 여는 Ctrl+Shift+K인지 본다. */
export function isCitationShortcut(event: KeyboardEvent): boolean {
  return isCtrlK(event, true)
}

function createRow(
  source: Source,
  index: number,
  yearLabels: ReadonlyMap<string, string>,
): HTMLElement {
  const row = document.createElement('li')
  row.id = `citation-option-${index}`
  row.className = 'reference-option'
  row.setAttribute('role', 'option')
  row.setAttribute('aria-selected', 'false')
  const text = document.createElement('span')
  text.className = 'reference-option-text'
  text.append(...renderSource(source, yearLabels))
  row.append(text)
  return row
}

/** 참고문헌 목록에 보이는 모양 그대로 보여 준다. */
function renderSource(source: Source, yearLabels: ReadonlyMap<string, string>) {
  return renderRuns(formatSource(source.type, source, yearLabels.get(source.id)))
}

function createInput(placeholder: string): HTMLInputElement {
  const input = document.createElement('input')
  input.type = 'text'
  input.placeholder = placeholder
  input.autocomplete = 'off'
  input.spellcheck = false
  return input
}

function createButton(label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = label
  button.addEventListener('click', onClick)
  return button
}
