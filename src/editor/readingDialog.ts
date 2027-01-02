import type { Editor } from '@tiptap/core'
import { createButton } from './elements'
import { openModal } from './modalDialog'

interface ReadingWindow {
  /** 창을 가리는 이름. 도움말은 `help`다. */
  name: string
  title: string
  /** 제목과 [닫기] 사이에 두는 것 */
  body: HTMLElement
  /** 창을 열 때, 그리고 창의 제목이나 빈 곳을 눌렀을 때 초점을 둔다. */
  focus: () => void
}

interface ReadingDialog {
  name: string
  title: string
  content: readonly HTMLElement[]
}

/**
 * 읽기만 하는 가운데 창을 띄운다. 닫으면 편집기로 돌아간다. 문서와 선택은 바꾸지 않는다.
 * 제목과 [닫기]는 늘 보이고, 무엇을 스크롤할지는 `body`의 모양이 정한다.
 */
export function openReadingWindow(editor: Editor, { name, title, body, focus }: ReadingWindow) {
  const dom = document.createElement('dialog')
  dom.className = `settings-dialog reading-dialog ${name}-dialog`
  const heading = document.createElement('h2')
  heading.id = `${name}-title`
  heading.textContent = title
  dom.setAttribute('aria-labelledby', heading.id)

  const buttons = document.createElement('div')
  buttons.className = 'settings-buttons'
  buttons.append(createButton('닫기', () => modal.close()))
  dom.append(heading, body, buttons)

  const modal = openModal(dom, () => {
    if (!editor.isDestroyed) editor.view.focus()
  })
  // 제목이나 빈 곳을 누르면 초점이 창으로 간다. 그 뒤에도 키보드로 계속 쓸 수 있게 한다.
  dom.addEventListener('focus', focus)
  focus()
}

/** 글 한 덩어리를 보여 주는 창을 띄운다. 창이 화면보다 길면 제목과 [닫기]는 두고 내용만 스크롤한다. */
export function openReadingDialog(editor: Editor, { name, title, content }: ReadingDialog) {
  // 초점을 두어야 키보드로 스크롤된다.
  const region = document.createElement('div')
  region.className = 'reading-content'
  region.tabIndex = 0
  region.setAttribute('role', 'region')
  region.setAttribute('aria-label', `${title} 내용`)
  region.append(...content)
  openReadingWindow(editor, {
    name,
    title,
    body: region,
    focus: () => region.focus({ preventScroll: true }),
  })
}
