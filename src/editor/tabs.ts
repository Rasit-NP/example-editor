import { createButton } from './elements'

/** 탭 하나 */
export interface TabSection {
  name: string
  dom: HTMLElement
}

interface TabOptions {
  /** 요소의 id와 class 앞에 붙는 이름. 예: `settings`이면 `settings-tabs`, `settings-content` */
  prefix: string
  /** 이름을 세로로 늘어놓는다. ←, → 대신 ↑, ↓로 옮긴다. */
  isVertical?: boolean
}

interface Tabs {
  /** 이름의 목록 */
  tabs: HTMLElement
  /** 고른 탭의 내용. 내용이 길면 여기를 스크롤하고, 탭을 바꾸면 맨 위로 돌아간다. */
  content: HTMLElement
  /** 지금 고른 탭의 이름에 초점을 둔다. */
  focusSelected: () => void
}

/** 이름을 늘어놓고, 고른 탭 하나만 보여 준다. 화살표 키로도 옮기고, 끝에서는 반대쪽 끝으로 이어진다. */
export function createTabs(
  sections: readonly TabSection[],
  { prefix, isVertical = false }: TabOptions,
): Tabs {
  const tabs = document.createElement('div')
  tabs.className = `${prefix}-tabs`
  tabs.setAttribute('role', 'tablist')
  if (isVertical) tabs.setAttribute('aria-orientation', 'vertical')
  const content = document.createElement('div')
  content.className = `${prefix}-content`

  const buttons = sections.map(({ name, dom }, index) => {
    const button = createButton(name, () => select(index))
    button.id = `${prefix}-tab-${index}`
    button.setAttribute('role', 'tab')
    dom.id = `${prefix}-panel-${index}`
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
  const [previousKey, nextKey] = isVertical ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight']
  tabs.addEventListener('keydown', (event) => {
    const step = event.key === nextKey ? 1 : event.key === previousKey ? -1 : 0
    const index = buttons.findIndex((button) => button === event.target)
    if (step === 0 || index < 0) return
    // 이름의 목록이 넘쳐 스크롤될 때, 초점이 옮겨지면서 한 번 더 스크롤되지 않게 한다.
    if (isVertical) event.preventDefault()
    const next = (index + step + buttons.length) % buttons.length
    select(next)
    buttons[next]!.focus()
  })
  tabs.append(...buttons)
  content.append(...sections.map(({ dom }) => dom))
  select(0)
  return {
    tabs,
    content,
    focusSelected: () => buttons.find((button) => button.tabIndex === 0)?.focus(),
  }
}
