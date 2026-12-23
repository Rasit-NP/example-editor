import type { Editor } from '@tiptap/core'
import type { Command } from '@tiptap/pm/state'
import type { NumberingSettings } from '../numbering/numbering'
import type { BibliographyPanel } from './bibliographyPanel'
import { finishComposition } from './composition'
import { copyDocument } from './copyDocument'
import { addSubExample, insertExample } from './exampleCommands'
import { runCommand } from './exampleKeymap'
import { getBrokenReferences } from './exampleNumbering'
import { openHelpDialog } from './helpDialog'
import { selectNextBrokenReference } from './reference'
import { openReferencePicker } from './referencePicker'
import { openSettingsDialog } from './settingsDialog'

interface ToolbarOptions {
  /** 설정 창에서 표기 설정을 바꿀 때마다 부른다. */
  onChooseSettings?: (settings: Readonly<NumberingSettings>) => void
  /** 처음에 줄 번호가 켜져 있는지 */
  isLineNumbersShown?: boolean
  /** [줄 번호]를 눌러 켜고 끌 때마다 부른다. */
  onToggleLineNumbers?: (isShown: boolean) => void
  /** [참고문헌]으로 열고 닫을 패널 */
  bibliographyPanel?: BibliographyPanel
}

/** 복사했다고 알리는 글을 보여 주는 시간(ms) */
const COPIED_MESSAGE_TIME = 5000

/** 예문과 참조를 넣는 버튼, 설정, 줄 번호, 참고문헌, 복사, 도움말 버튼, 오류 참조의 개수를 주어진 요소 안에 만들고 편집기에 연결한다. */
export function createToolbar(
  element: HTMLElement,
  editor: Editor,
  {
    onChooseSettings,
    isLineNumbersShown = true,
    onToggleLineNumbers,
    bibliographyPanel,
  }: ToolbarOptions = {},
) {
  const addButton = (label: string, title: string, action: () => void) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = label
    button.title = title
    button.addEventListener('click', () => {
      // 참조 목록, 설정 창, 도움말 창은 열리면서 초점을 가져가므로 편집기에 먼저 초점을 둔다.
      editor.view.focus()
      action()
    })
    element.append(button)
    return button
  }
  const run = (command: Command) => () => runCommand(editor.view, command)

  addButton('예문', '새 예문 넣기 (Ctrl+Enter)', run(insertExample))
  const subExampleButton = addButton('하위 예문', '하위 예문 추가 (Alt+Enter)', run(addSubExample))
  addButton('참조', '참조 넣기 (Ctrl+K)', run(openReferencePicker))
  addButton('설정', '번호와 참조의 표기 바꾸기', () => openSettingsDialog(editor, onChooseSettings))
  const lineNumbersButton = addButton('줄 번호', '왼쪽의 줄 번호 켜고 끄기', () => {
    isLineNumbersShown = !isLineNumbersShown
    showPressed()
    onToggleLineNumbers?.(isLineNumbersShown)
  })
  const showPressed = () => lineNumbersButton.setAttribute('aria-pressed', `${isLineNumbersShown}`)
  showPressed()
  const bibliographyButton = addButton('참고문헌', '오른쪽의 참고문헌 열고 닫기', () => {
    void finishComposition(editor.view).then(() => bibliographyPanel?.toggle())
  })
  // 쓰던 문헌이 있으면 닫지 않을 수도 있으므로, 실제로 열리고 닫힌 다음에 바꾼다.
  const showBibliographyPressed = (isShown: boolean) =>
    bibliographyButton.setAttribute('aria-pressed', `${isShown}`)
  showBibliographyPressed(bibliographyPanel?.isShown() ?? false)
  bibliographyPanel?.onToggle(showBibliographyPressed)
  addButton('전체 복사', '한글에 붙여 넣을 수 있게 문서 전체를 복사', () => {
    void copyDocument(editor).then((isCopied) => {
      if (isCopied) showCopied()
    })
  })
  addButton('도움말', '쓰는 방법과 단축키 보기', () => {
    void finishComposition(editor.view).then(() => openHelpDialog(editor))
  })
  const status = document.createElement('div')
  status.className = 'copy-status'
  status.setAttribute('role', 'status')
  element.append(status)
  const brokenButton = addButton('', '다음 오류 참조로 이동', run(selectNextBrokenReference))
  brokenButton.className = 'broken-references'

  let hideTimer: ReturnType<typeof setTimeout> | undefined
  const showCopied = () => {
    clearTimeout(hideTimer)
    status.textContent = '복사했습니다'
    hideTimer = setTimeout(() => (status.textContent = ''), COPIED_MESSAGE_TIME)
  }

  // 버튼을 눌러도 편집기의 커서가 사라지지 않게 한다.
  element.addEventListener('mousedown', (event) => event.preventDefault())

  const update = () => {
    subExampleButton.disabled = !addSubExample(editor.state)
    const { length } = getBrokenReferences(editor.state)
    const label = `오류 참조 ${length}개`
    if (brokenButton.textContent !== label) brokenButton.textContent = label
    brokenButton.disabled = length === 0
  }
  editor.on('transaction', update)
  update()
}
