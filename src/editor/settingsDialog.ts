import type { Editor } from '@tiptap/core'
import type { DocumentSettings } from '../storage/documentSettings'
import { getDocumentSettings, setDocumentSettings } from './documentContent'
import { createButton } from './elements'
import { openModal } from './modalDialog'
import { createCitationSection } from './settingsCitationSection'
import { createNumberingSection } from './settingsNumberingSection'
import type { RowContext } from './settingsRows'
import { createTemplateSection } from './settingsTemplateSection'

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
