import type { Editor } from '@tiptap/core'
import type { DocumentSettings } from '../storage/documentSettings'
import { getDocumentSettings, setDocumentSettings } from './documentContent'
import { createButton } from './elements'
import { openModal } from './modalDialog'
import { createCitationSection } from './settingsCitationSection'
import { createNumberingSection } from './settingsNumberingSection'
import type { RowContext } from './settingsRows'
import { createTemplateSection } from './settingsTemplateSection'
import { createTabs } from './tabs'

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
  const { tabs, content } = createTabs(
    [
      { name: '예문과 참조', dom: createNumberingSection(context) },
      { name: '본문 인용', dom: createCitationSection(context) },
      { name: '참고문헌 목록', dom: createTemplateSection(context) },
    ],
    { prefix: 'settings' },
  )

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
