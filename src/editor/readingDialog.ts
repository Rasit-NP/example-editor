import type { Editor } from '@tiptap/core'
import { openModal } from './modalDialog'

interface ReadingDialog {
  /** 창을 가리는 이름. 도움말은 `help`다. */
  name: string
  title: string
  content: readonly HTMLElement[]
}

/**
 * 읽기만 하는 가운데 창을 띄운다. 닫으면 편집기로 돌아간다. 문서와 선택은 바꾸지 않는다.
 * 창이 화면보다 길면 제목과 [닫기]는 두고 내용만 스크롤한다.
 */
export function openReadingDialog(editor: Editor, { name, title, content }: ReadingDialog) {
  const dom = document.createElement('dialog')
  dom.className = `settings-dialog reading-dialog ${name}-dialog`
  const heading = document.createElement('h2')
  heading.id = `${name}-title`
  heading.textContent = title
  dom.setAttribute('aria-labelledby', heading.id)

  // 초점을 두어야 키보드로 스크롤된다.
  const region = document.createElement('div')
  region.className = 'reading-content'
  region.tabIndex = 0
  region.setAttribute('role', 'region')
  region.setAttribute('aria-label', `${title} 내용`)
  region.append(...content)

  const buttons = document.createElement('div')
  buttons.className = 'settings-buttons'
  const closeButton = document.createElement('button')
  closeButton.type = 'button'
  closeButton.textContent = '닫기'
  closeButton.addEventListener('click', () => modal.close())
  buttons.append(closeButton)
  dom.append(heading, region, buttons)

  const modal = openModal(dom, () => {
    if (!editor.isDestroyed) editor.view.focus()
  })
  // 제목이나 빈 곳을 누르면 초점이 창으로 간다. 그 뒤에도 키보드로 스크롤할 수 있게 한다.
  dom.addEventListener('focus', () => region.focus({ preventScroll: true }))
  region.focus()
}
