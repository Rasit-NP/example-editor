import { filterTargets, formatNumbers, parseNumbers, type ReferenceTarget } from './referenceTargets'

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
  /** 이미 넣은 참조를 고치려고 열었으면 그 참조가 지금 가리키는 것. 고른 채로 연다. */
  initialIds?: readonly string[]
  getAnchor: () => Anchor
  /** 여러 개를 가리키는 참조가 보일 글자. 여럿을 고르는 동안 미리 보여 준다. */
  describe: (targetIds: readonly string[]) => string
  /** 고른 것을 가리키는 참조를 넣는다. 하나를 골랐거나, 번호를 입력하거나 Ctrl·Shift로 여럿을 골랐다. */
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
  list.setAttribute('aria-multiselectable', 'true')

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
  /** 고른 것. 문서 순서다. 둘 이상이면 Enter로 모두 넣는다. */
  let picked: readonly ReferenceTarget[] = []
  /** 키보드로 옮겨 다니는 항목. 하나만 골랐으면 그것이다. */
  let active: ReferenceTarget | undefined
  /** Shift로 넓히는 범위의 시작 */
  let anchor: ReferenceTarget | undefined
  /** `3~5`처럼 여럿을 가리키는 번호를 입력해서 목록에 그것만 보이는 상태 */
  let byNumbers = false
  /** 검색 칸의 글 */
  let query = ''
  /** 목록에 보이는 항목을 정한 검색어. 여러 개를 골랐다가 하나로 돌아오면 검색 칸에 되돌린다. */
  let baseQuery = ''
  const rows = new Map<ReferenceTarget, HTMLElement>()
  const listeners = new AbortController()

  const setInput = (text: string) => {
    input.value = text
    query = text
  }

  /** 고른 것과 그 안내를 화면에 보여 준다. */
  const render = () => {
    const shown = new Set(picked)
    for (const [target, row] of rows) row.setAttribute('aria-selected', String(shown.has(target)))
    const row = active && rows.get(active)
    if (row) input.setAttribute('aria-activedescendant', row.id)
    else input.removeAttribute('aria-activedescendant')

    list.hidden = visible.length === 0
    input.setAttribute('aria-expanded', String(visible.length > 0))
    const isMany = picked.length > 1 || (byNumbers && picked.length > 0)
    message.hidden = !isMany && visible.length > 0
    if (isMany) message.textContent = `Enter를 누르면 넣습니다: ${options.describe(ids())}`
    else if (visible.length > 0) message.textContent = ''
    else if (byNumbers || targets.length > 0) message.textContent = '맞는 예문이 없습니다.'
    else message.textContent = '예문이 없습니다.'
  }

  const ids = () => picked.map(({ id }) => id)

  const showRows = () => {
    const shown = new Set(visible)
    for (const [target, row] of rows) row.hidden = !shown.has(target)
  }

  const applyQuery = () => {
    baseQuery = query
    const numbers = parseNumbers(targets, query)
    if (numbers !== undefined) {
      // 번호로 고른 것만 보여 주고 모두 고른다. 넣을 수 없는 번호면 없다고 알린다.
      byNumbers = true
      picked = numbers ? targets.filter(({ id }) => numbers.includes(id)) : []
      visible = picked
      active = undefined
      anchor = picked[0]
      showRows()
      render()
      list.scrollTop = 0
      return
    }
    byNumbers = false
    const filtered = filterTargets(targets, query)
    visible = filtered.targets
    showRows()
    const initial = query.trim() === '' && visible.find(({ id }) => id === options.initialId)
    pickOne(filtered.exact ?? (initial || visible[0]))
    render()
    // 앞뒤의 예문도 함께 보이게 가운데에 둔다.
    revealActive('center')
  }

  const pickOne = (target: ReferenceTarget | undefined) => {
    picked = target ? [target] : []
    active = target
    anchor = target
  }

  /**
   * Ctrl이나 Shift로 고른 것을 바꾼다. 여러 개를 고른 동안에는 검색 칸에 그 번호를 보여 주고,
   * 하나로 돌아오면 검색 칸을 원래 검색어로 되돌린다.
   */
  const changePicks = (next: readonly ReferenceTarget[], nextActive: ReferenceTarget) => {
    picked = targets.filter((target) => next.includes(target))
    active = picked.length === 1 ? picked[0] : nextActive
    if (picked.length > 1) setInput(formatNumbers(targets, ids()))
    else if (byNumbers) {
      // 번호로 고른 것만 보이던 목록이면, 남은 하나의 번호를 입력한 것처럼 다시 찾는다.
      setInput(formatNumbers(targets, ids()))
      applyQuery()
      return
    } else setInput(baseQuery)
    render()
    revealActive('nearest')
  }

  /** `from`부터 `to`까지 목록에 보이는 것 가운데 `from`과 같은 종류인 것과 `to` */
  const range = (from: ReferenceTarget, to: ReferenceTarget): ReferenceTarget[] => {
    const start = visible.indexOf(from)
    const end = visible.indexOf(to)
    const between = visible.slice(Math.min(start, end), Math.max(start, end) + 1)
    return between.filter((target) => target.kind === from.kind || target === to)
  }

  const toggle = (target: ReferenceTarget) => {
    if (!picked.includes(target)) changePicks([...picked, target], target)
    // 하나뿐인 것은 빼지 않는다. 고른 것이 없으면 Enter로 넣을 것이 없다.
    else if (picked.length > 1) changePicks(picked.filter((one) => one !== target), target)
    anchor = target
  }

  const extendTo = (target: ReferenceTarget) => {
    changePicks(range(anchor ?? target, target), target)
  }

  /** 고친다고 열었을 때 지금 가리키는 것을 고르고 검색 칸에 그 번호를 채운다. */
  const pickIds = (initialIds: readonly string[]) => {
    const found = targets.filter(({ id }) => initialIds.includes(id))
    if (found.length === 0) return false
    picked = found
    active = found.at(-1)
    anchor = found[0]
    setInput(formatNumbers(targets, ids()))
    render()
    revealActive('center')
    return true
  }

  const revealActive = (align: 'center' | 'nearest') => {
    const row = active && rows.get(active)
    if (!row) return
    const above = row.offsetTop
    const below = above + row.offsetHeight - list.clientHeight
    if (align === 'center') list.scrollTop = (above + below) / 2
    else if (list.scrollTop > above) list.scrollTop = above
    else if (list.scrollTop < below) list.scrollTop = below
  }

  /** ↑, ↓: 하나를 골라 옮긴다. 여러 개를 골랐으면 옮긴 하나만 남긴다. */
  const moveActive = (step: -1 | 1) => {
    if (byNumbers || !active) return
    const next = visible[visible.indexOf(active) + step]
    if (picked.length > 1) {
      anchor = next ?? active
      changePicks([anchor], anchor)
    } else if (next) {
      pickOne(next)
      render()
      revealActive('nearest')
    }
  }

  /** Shift+↑, Shift+↓: 범위의 시작과 같은 종류의 다음 항목까지 넓히거나 줄인다. */
  const extendActive = (step: -1 | 1) => {
    if (byNumbers || !active || !anchor) return
    const kind = anchor.kind
    let index = visible.indexOf(active) + step
    while (visible[index] && visible[index]!.kind !== kind) index += step
    const next = visible[index]
    if (next) extendTo(next)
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
    // 여러 개를 골라 둔 것은 번호가 바뀌어도 그대로 고른 채로 둔다.
    const kept = !byNumbers && picked.length > 1 ? ids() : undefined
    targets = newTargets
    picked = []
    active = undefined
    anchor = undefined
    rows.clear()
    targets.forEach((target, index) => rows.set(target, createRow(target, index)))
    list.replaceChildren(...rows.values())
    if (kept) setInput(baseQuery)
    applyQuery()
    if (kept) pickIds(kept)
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

    const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
    if (step !== 0 && event.shiftKey) extendActive(step)
    else if (step !== 0) moveActive(step)
    else if (event.key === 'Enter') {
      if (picked.length > 0) options.onChoose(ids())
    } else if (event.key === 'Escape') options.onCancel(input.value, 'escape')
    else return
    event.preventDefault()
  })

  // 목록을 눌러도 초점이 검색 칸에 남게 한다.
  dom.addEventListener('mousedown', (event) => {
    if (event.target !== input) event.preventDefault()
  })

  // Ctrl+클릭은 고르거나 빼고, Shift+클릭은 범위를 고른다. 그냥 누르면 누른 것 하나를 넣는다.
  list.addEventListener('click', (event) => {
    const target = [...rows].find(([, row]) => row.contains(event.target as Node))?.[0]
    if (!target) return
    if (event.shiftKey) extendTo(target)
    else if (event.ctrlKey || event.metaKey) toggle(target)
    else options.onChoose([target.id])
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
  const isFilled = options.initialIds ? pickIds(options.initialIds) : false

  return {
    focus: () => {
      input.focus({ preventScroll: true })
      // 고치려고 열었으면 바로 새 번호를 입력해 채운 번호를 바꾸게 한다.
      if (isFilled) input.select()
    },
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
