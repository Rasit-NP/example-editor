import type { Editor } from '@tiptap/core'
import type { Command } from '@tiptap/pm/state'
import type { DocumentSettings } from '../storage/documentSettings'
import type { BibliographyPanel } from './bibliographyPanel'
import { finishComposition } from './composition'
import { copyDocument } from './copyDocument'
import { createButton } from './elements'
import { addSubExample, insertExample } from './exampleCommands'
import { runCommand } from './exampleKeymap'
import { openHelpDialog } from './helpDialog'
import type { IconName } from './icons'
import { getBrokenPositions, selectNextBroken } from './reference'
import { openReferencePicker } from './referencePicker'
import { openSettingsDialog } from './settingsDialog'
import { openUpdateHistory } from './updateDialog'

interface ToolbarOptions {
  /** 설정 창에서 표기 설정을 바꿀 때마다 부른다. */
  onChooseSettings?: (settings: Readonly<DocumentSettings>) => void
  /** 처음에 줄 번호가 켜져 있는지 */
  isLineNumbersShown?: boolean
  /** [줄 번호]를 눌러 켜고 끌 때마다 부른다. */
  onToggleLineNumbers?: (isShown: boolean) => void
  /** [참고문헌]으로 열고 닫을 패널 */
  bibliographyPanel?: BibliographyPanel
}

/** 복사했다고 알리는 글을 보여 주는 시간(ms) */
const COPIED_MESSAGE_TIME = 5000

/** 기능별로 묶은 버튼과, 복사했다고 알리는 글, 오류 참조와 인용의 개수를 주어진 요소 안에 만들고 편집기에 연결한다. */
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
  /** 버튼의 묶음을 더한다. 화면 낭독기는 묶음에 들어갈 때 `name`을 읽는다. */
  const addGroup = (name: string) => {
    const group = document.createElement('div')
    group.className = 'toolbar-group'
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', name)
    element.append(group)
    return group
  }
  const addButton = (
    parent: HTMLElement,
    icon: IconName,
    label: string,
    title: string,
    action: () => void,
  ) => {
    const press = () => {
      // 참조 목록, 설정 창, 도움말 창, 업데이트 내역 창은 열리면서 초점을 가져가므로 편집기에 먼저 초점을 둔다.
      editor.view.focus()
      action()
    }
    const button = createButton(label, press, icon)
    button.title = title
    parent.append(button)
    return button
  }
  const run = (command: Command) => () => runCommand(editor.view, command)

  const insertGroup = addGroup('예문과 참조 넣기')
  insertGroup.classList.add('insert')
  addButton(insertGroup, 'text_number_list_ltr', '예문', '새 예문 넣기 (Ctrl+Enter)', run(insertExample))
  const subExampleButton = addButton(
    insertGroup,
    'text_bullet_list_tree',
    '하위 예문',
    '하위 예문 추가 (Alt+Enter)',
    run(addSubExample),
  )
  addButton(insertGroup, 'link', '참조', '참조 넣기 (Ctrl+K)', run(openReferencePicker))

  const viewGroup = addGroup('참고문헌과 줄 번호 보기')
  const bibliographyButton = addButton(
    viewGroup,
    'library',
    '참고문헌',
    '오른쪽의 참고문헌 열고 닫기',
    () => void finishComposition(editor.view).then(() => bibliographyPanel?.toggle()),
  )
  // 쓰던 문헌이 있으면 닫지 않을 수도 있으므로, 실제로 열리고 닫힌 다음에 바꾼다.
  const showBibliographyPressed = (isShown: boolean) =>
    bibliographyButton.setAttribute('aria-pressed', `${isShown}`)
  showBibliographyPressed(bibliographyPanel?.isShown() ?? false)
  bibliographyPanel?.onToggle(showBibliographyPressed)
  const lineNumbersButton = addButton(
    viewGroup,
    'number_symbol_square',
    '줄 번호',
    '왼쪽의 줄 번호 켜고 끄기',
    () => {
      isLineNumbersShown = !isLineNumbersShown
      showPressed()
      onToggleLineNumbers?.(isLineNumbersShown)
    },
  )
  const showPressed = () => lineNumbersButton.setAttribute('aria-pressed', `${isLineNumbersShown}`)
  showPressed()

  const documentGroup = addGroup('설정과 복사')
  addButton(documentGroup, 'settings', '설정', '번호, 참조, 인용, 참고문헌의 표기 바꾸기', () =>
    openSettingsDialog(editor, onChooseSettings),
  )
  addButton(
    documentGroup,
    'copy',
    '전체 복사',
    '한글에 붙여 넣을 수 있게 문서 전체와 참고문헌을 복사',
    () => {
      void copyDocument(editor).then((isCopied) => {
        if (isCopied) showCopied()
      })
    },
  )

  const helpGroup = addGroup('도움말과 업데이트 내역')
  addButton(helpGroup, 'question_circle', '도움말', '쓰는 방법과 단축키 보기', () => {
    void finishComposition(editor.view).then(() => openHelpDialog(editor))
  })
  addButton(helpGroup, 'history', '업데이트 내역', '버전마다 바뀐 것 보기', () => {
    void finishComposition(editor.view).then(() => openUpdateHistory(editor))
  })

  const status = document.createElement('div')
  status.className = 'copy-status'
  status.setAttribute('role', 'status')
  element.append(status)
  const brokenButton = addButton(
    element,
    'error_circle',
    '',
    '다음 오류 참조나 인용으로 이동',
    run(selectNextBroken),
  )
  brokenButton.className = 'broken-references'
  const brokenLabel = document.createElement('span')
  brokenButton.append(brokenLabel)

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
    const { length } = getBrokenPositions(editor.state)
    const label = `오류 ${length}개`
    if (brokenLabel.textContent !== label) brokenLabel.textContent = label
    brokenButton.disabled = length === 0
  }
  editor.on('transaction', update)
  update()
}
