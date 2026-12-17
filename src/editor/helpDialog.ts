import type { Editor } from '@tiptap/core'
import { claimFirstHelp } from '../storage/helpRecord'
import { openModal } from './modalDialog'

interface HelpSection {
  title: string
  /** 하려는 일과 그때 누르는 키 */
  keys?: readonly (readonly [action: string, keys: string])[]
  notes?: readonly string[]
}

/** 도움말에 담는 내용. `로 감싼 것은 누르는 키나 입력하는 글자다. */
const SECTIONS: readonly HelpSection[] = [
  {
    title: '예문 쓰기',
    keys: [
      ['새 예문 넣기', '`Ctrl+Enter`'],
      ['쓴 글을 첫 하위 예문으로 바꾸기', '`Tab`'],
      ['첫 하위 예문으로 바꾼 글 되돌리기', '`Shift+Tab`'],
      ['하위 예문 추가하기', '`Alt+Enter`'],
      ['하위 예문에서 다음 하위 예문 추가하기', '`Enter`'],
      ['빈 하위 예문에서 본문으로 나가기', '`Enter`'],
      ['같은 예문 안에서 줄 바꾸기', '`Shift+Enter`'],
    ],
  },
  {
    title: '참조 넣기',
    notes: [
      '`((`나 `Ctrl+K`를 누르고 `3`이나 `1가`처럼 번호를 입력한 뒤 `Enter`를 누릅니다.',
      '예문이 옮겨지면 참조 번호도 저절로 바뀝니다.',
      '참조 바로 뒤에 붙여 쓴 조사(은/는, 이/가, 을/를, 으로/로, 이다/다 등)도 번호에 맞춰 저절로 고쳐집니다. 쓰는 동안에는 그대로 두고, 띄어 쓰거나 커서를 옮기면 고칩니다.',
    ],
  },
  {
    title: '옮기기와 지우기',
    keys: [
      ['하위 예문 옮기기', '`Alt+↑` `Alt+↓`'],
      ['예문 옮기기', '`Alt+Shift+↑` `Alt+Shift+↓`'],
    ],
    notes: [
      '번호나 기호를 끌어서 옮길 수도 있습니다.',
      '번호나 기호를 클릭하면 통째로 선택되어 복사하거나 잘라내거나 지울 수 있습니다.',
    ],
  },
  {
    title: '글자 모양',
    keys: [
      ['굵게', '`Ctrl+B`'],
      ['밑줄', '`Ctrl+U`'],
    ],
  },
  {
    title: '저장',
    keys: [
      ['저장하기', '`Ctrl+S`'],
      ['열기', '`Ctrl+O`'],
    ],
    notes: [
      '파일에는 자동으로 저장되지 않으므로 직접 저장해야 합니다.',
      '원고는 이 PC에만 저장되고 인터넷으로 보내지 않습니다.',
    ],
  },
  {
    title: '한글로 옮기기',
    notes: [
      '[전체 복사]를 누르고 한글에서 `Ctrl+V`를 누릅니다.',
      '표, 각주, 그 밖의 서식은 한글에서 넣습니다.',
    ],
  },
]

/** 도움말 창을 띄운다. 닫으면 편집기로 돌아간다. 문서와 선택은 바꾸지 않는다. */
export function openHelpDialog(editor: Editor) {
  const dom = document.createElement('dialog')
  dom.className = 'settings-dialog help-dialog'
  const title = document.createElement('h2')
  title.id = 'help-title'
  title.textContent = '도움말'
  dom.setAttribute('aria-labelledby', title.id)

  // 창이 화면보다 길면 제목과 [닫기]는 두고 이 안에서만 스크롤한다. 초점을 두어야 키보드로 스크롤된다.
  const content = document.createElement('div')
  content.className = 'help-content'
  content.tabIndex = 0
  content.setAttribute('role', 'region')
  content.setAttribute('aria-label', '도움말 내용')
  content.append(...SECTIONS.map(createSection))

  const buttons = document.createElement('div')
  buttons.className = 'settings-buttons'
  const closeButton = document.createElement('button')
  closeButton.type = 'button'
  closeButton.textContent = '닫기'
  closeButton.addEventListener('click', () => modal.close())
  buttons.append(closeButton)
  dom.append(title, content, buttons)

  const modal = openModal(dom, () => {
    if (!editor.isDestroyed) editor.view.focus()
  })
  // 제목이나 빈 곳을 누르면 초점이 창으로 간다. 그 뒤에도 키보드로 스크롤할 수 있게 한다.
  dom.addEventListener('focus', () => content.focus({ preventScroll: true }))
  content.focus()
}

/** 이 PC에서 에디터를 처음 열었으면 도움말 창을 띄운다. */
export function openHelpOnFirstVisit(editor: Editor) {
  if (claimFirstHelp()) openHelpDialog(editor)
}

function createSection({ title, keys = [], notes = [] }: HelpSection): HTMLElement {
  const section = document.createElement('section')
  const heading = document.createElement('h3')
  heading.textContent = title
  section.append(heading)

  if (keys.length > 0) {
    const list = document.createElement('dl')
    for (const [action, text] of keys) {
      const row = document.createElement('div')
      const term = document.createElement('dt')
      term.textContent = action
      const description = document.createElement('dd')
      appendText(description, text)
      row.append(term, description)
      list.append(row)
    }
    section.append(list)
  }
  if (notes.length > 0) {
    const list = document.createElement('ul')
    for (const note of notes) {
      const item = document.createElement('li')
      appendText(item, note)
      list.append(item)
    }
    section.append(list)
  }
  return section
}

/** 글을 넣는다. `로 감싼 부분은 `<kbd>`로 만든다. */
function appendText(element: HTMLElement, text: string) {
  text.split('`').forEach((part, index) => {
    if (index % 2 === 0) {
      element.append(part)
      return
    }
    const key = document.createElement('kbd')
    key.textContent = part
    element.append(key)
  })
}
