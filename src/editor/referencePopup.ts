import { filterTargets, parseNumbers, type ReferenceTarget } from './referenceTargets'

/** 목록과 커서 줄 사이의 거리(px) */
const ANCHOR_GAP = 4
/** 목록과 화면 끝 사이에 남기는 거리(px) */
const SCREEN_MARGIN = 8
const MAX_HEIGHT = 360
/** 한 줄에 넣을 글의 최대 길이. 화면에 보이는 것보다 넉넉하다. */
const MAX_TEXT_LENGTH = 100

/** 커서의 화면 위치 */
export interface Anchor {
  left: number
  top: number
  bottom: number
}

interface PopupOptions {
  targets: readonly ReferenceTarget[]
  /** 검색어가 없을 때 선택되어 있을 항목. 없으면 첫 항목을 선택한다. */
  initialId: string | undefined
  getAnchor: () => Anchor
  /** 여러 개를 가리키는 참조가 보일 글자. 번호를 입력해 여럿을 고르는 동안 미리 보여 준다. */
  describe: (targetIds: readonly string[]) => string
  /** 고른 것을 가리키는 참조를 넣는다. 목록에서 하나를 골랐거나, 번호를 입력해 여럿을 골랐다. */
  onChoose: (targetIds: readonly string[]) => void
  /** Esc를 누르거나 목록 밖을 눌러 그냥 닫을 때, 검색 칸에 입력한 글과 함께 부른다. */
  onCancel: (query: string, by: 'escape' | 'outside') => void
}

export interface ReferencePopup {
  focus: () => void
  /** 문서나 표기 설정이 바뀌었을 때 목록을 새로 채운다. */
  setTargets: (targets: readonly ReferenceTarget[]) => void
  destroy: () => void
}

/** 검색 칸과 참조 목록을 커서 옆에 띄운다. 초점은 늘 검색 칸에 있다. */
export function createReferencePopup(options: PopupOptions): ReferencePopup {
  const dom = document.createElement('div')
  dom.className = 'reference-popup'
  dom.setAttribute('role', 'dialog')
  dom.setAttribute('aria-label', '참조 넣기')

  const list = document.createElement('ul')
  list.id = 'reference-list'
  list.setAttribute('role', 'listbox')
  list.setAttribute('aria-label', '예문 목록')

  const input = document.createElement('input')
  input.type = 'text'
  input.placeholder = '번호나 글로 찾기'
  input.autocomplete = 'off'
  input.spellcheck = false
  input.setAttribute('role', 'combobox')
  input.setAttribute('aria-label', '참조할 예문 찾기')
  input.setAttribute('aria-autocomplete', 'list')
  input.setAttribute('aria-controls', list.id)

  const message = document.createElement('p')
  message.setAttribute('role', 'status')

  dom.append(input, list, message)

  let targets: readonly ReferenceTarget[] = []
  let visible: readonly ReferenceTarget[] = []
  let selected: ReferenceTarget | undefined
  /** `3~5`처럼 여럿을 가리키는 번호를 입력해 고른 것. 아니면 undefined다. */
  let chosen: readonly ReferenceTarget[] | undefined
  let query = ''
  const rows = new Map<ReferenceTarget, HTMLElement>()
  const listeners = new AbortController()

  const select = (target: ReferenceTarget | undefined) => {
    if (selected) rows.get(selected)?.setAttribute('aria-selected', 'false')
    selected = target
    const row = target && rows.get(target)
    row?.setAttribute('aria-selected', 'true')
    if (row) input.setAttribute('aria-activedescendant', row.id)
    else input.removeAttribute('aria-activedescendant')
  }

  const applyQuery = () => {
    const ids = parseNumbers(targets, query)
    if (ids !== undefined) {
      chooseNumbers(ids)
      return
    }
    chosen = undefined
    const filtered = filterTargets(targets, query)
    visible = filtered.targets

    const shown = new Set(visible)
    for (const [target, row] of rows) {
      row.hidden = !shown.has(target)
      // 번호로 여럿을 골랐다가 지운 것이면 그때 선택한 표시를 지운다.
      row.setAttribute('aria-selected', 'false')
    }

    list.hidden = visible.length === 0
    input.setAttribute('aria-expanded', String(visible.length > 0))
    message.hidden = visible.length > 0
    message.textContent =
      visible.length > 0 ? '' : targets.length > 0 ? '맞는 예문이 없습니다.' : '예문이 없습니다.'

    const initial = query.trim() === '' && visible.find(({ id }) => id === options.initialId)
    select(filtered.exact ?? (initial || visible[0]))
    // 앞뒤의 예문도 함께 보이게 가운데에 둔다.
    revealSelected('center')
  }

  /** 번호로 여럿을 고른 것만 보여 주고 모두 선택한다. 넣을 수 없는 번호면 없다고 알린다. */
  const chooseNumbers = (ids: readonly string[] | null) => {
    select(undefined)
    chosen = ids ? targets.filter(({ id }) => ids.includes(id)) : undefined
    visible = chosen ?? []
    const shown = new Set(visible)
    for (const [target, row] of rows) {
      row.hidden = !shown.has(target)
      row.setAttribute('aria-selected', String(shown.has(target)))
    }
    list.hidden = visible.length === 0
    input.setAttribute('aria-expanded', String(visible.length > 0))
    message.hidden = false
    message.textContent = ids
      ? `Enter를 누르면 넣습니다: ${options.describe(ids)}`
      : '맞는 예문이 없습니다.'
    list.scrollTop = 0
  }

  const revealSelected = (align: 'center' | 'nearest') => {
    const row = selected && rows.get(selected)
    if (!row) return
    const above = row.offsetTop
    const below = above + row.offsetHeight - list.clientHeight
    if (align === 'center') list.scrollTop = (above + below) / 2
    else if (list.scrollTop > above) list.scrollTop = above
    else if (list.scrollTop < below) list.scrollTop = below
  }

  const moveSelection = (step: -1 | 1) => {
    if (chosen) return
    const next = selected && visible[visible.indexOf(selected) + step]
    if (!next) return
    select(next)
    revealSelected('nearest')
  }

  const place = () => {
    const anchor = options.getAnchor()
    const { clientWidth: width, clientHeight: height } = document.documentElement
    // 화면을 넘겨서 커서가 보이지 않게 되어도 목록은 화면 안에 남긴다.
    const top = clamp(anchor.top, 0, height)
    const bottom = clamp(anchor.bottom, 0, height)
    const roomAbove = top - ANCHOR_GAP - SCREEN_MARGIN
    const roomBelow = height - bottom - ANCHOR_GAP - SCREEN_MARGIN
    const above = roomBelow < MAX_HEIGHT && roomAbove > roomBelow

    dom.style.maxHeight = `${Math.min(above ? roomAbove : roomBelow, MAX_HEIGHT)}px`
    dom.style.top = above ? 'auto' : `${bottom + ANCHOR_GAP}px`
    dom.style.bottom = above ? `${height - top + ANCHOR_GAP}px` : 'auto'
    const rightmost = width - SCREEN_MARGIN - dom.offsetWidth
    dom.style.left = `${Math.max(Math.min(anchor.left, rightmost), SCREEN_MARGIN)}px`
  }

  const setTargets = (newTargets: readonly ReferenceTarget[]) => {
    targets = newTargets
    selected = undefined
    chosen = undefined
    rows.clear()
    targets.forEach((target, index) => rows.set(target, createRow(target, index)))
    list.replaceChildren(...rows.values())
    applyQuery()
  }

  input.addEventListener('input', () => {
    // 한글 조합이 끝날 때 같은 글로 다시 올 수 있다. 화살표로 고른 항목을 잃지 않게 한다.
    if (input.value === query) return
    query = input.value
    applyQuery()
  })

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Tab' || isReferenceShortcut(event)) {
      event.preventDefault()
      return
    }
    // 한글을 조합하는 중의 키는 입력기의 것이다. 조합이 끝난 뒤에 같은 키가 다시 온다.
    if (event.isComposing || event.keyCode === 229) return
    if (event.ctrlKey || event.altKey || event.metaKey) return

    if (event.key === 'ArrowUp') moveSelection(-1)
    else if (event.key === 'ArrowDown') moveSelection(1)
    else if (event.key === 'Enter') {
      if (chosen) options.onChoose(chosen.map(({ id }) => id))
      else if (selected) options.onChoose([selected.id])
    } else if (event.key === 'Escape') options.onCancel(input.value, 'escape')
    else return
    event.preventDefault()
  })

  // 목록을 눌러도 초점이 검색 칸에 남게 한다.
  dom.addEventListener('mousedown', (event) => {
    if (event.target !== input) event.preventDefault()
  })

  list.addEventListener('click', (event) => {
    for (const [target, row] of rows) {
      if (row.contains(event.target as Node)) options.onChoose([target.id])
    }
  })

  const listenOutside = <Type extends keyof WindowEventMap>(type: Type, handle: () => void) => {
    const handleOutside = (event: WindowEventMap[Type]) => {
      if (!(event.target instanceof Node && dom.contains(event.target))) handle()
    }
    window.addEventListener(type, handleOutside, { capture: true, signal: listeners.signal })
  }
  listenOutside('mousedown', () => options.onCancel(input.value, 'outside'))
  listenOutside('scroll', place)
  listenOutside('resize', place)

  document.body.append(dom)
  place()
  setTargets(options.targets)

  return {
    focus: () => input.focus({ preventScroll: true }),
    setTargets,
    destroy: () => {
      listeners.abort()
      dom.remove()
    },
  }
}

/** Ctrl+K인지 본다. 한글 입력 상태나 조합 중에는 `key`가 달라지므로 자판의 위치도 본다. */
export function isReferenceShortcut(event: KeyboardEvent): boolean {
  const isK = event.code === 'KeyK' || event.key.toLowerCase() === 'k'
  return isK && event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey
}

function createRow(target: ReferenceTarget, index: number): HTMLElement {
  const row = document.createElement('li')
  row.id = `reference-option-${index}`
  row.className = target.kind === 'example' ? 'reference-option' : 'reference-option sub'
  row.setAttribute('role', 'option')
  row.setAttribute('aria-selected', 'false')

  const addPart = (className: string, text: string) => {
    const part = document.createElement('span')
    part.className = className
    part.textContent = text
    row.append(part)
  }
  addPart('reference-option-number', target.displayText)
  if (target.text.trim() === '') addPart('reference-option-text empty', '(내용 없음)')
  else addPart('reference-option-text', target.text.slice(0, MAX_TEXT_LENGTH))
  // 목록을 좁히거나 넘겨서 예문이 보이지 않아도 어느 예문의 것인지 알 수 있게 한다.
  if (target.kind === 'subExample') addPart('reference-option-full', target.referenceText)
  return row
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}
