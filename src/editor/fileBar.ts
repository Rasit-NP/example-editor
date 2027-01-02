import type { Editor } from '@tiptap/core'
import { createDocumentFile, type DocumentFile, type DocumentFileState } from '../storage/documentFile'
import type { FileAccess } from '../storage/fileAccess'
import { finishComposition } from './composition'
import { openConfirmDialog, openNoticeDialog } from './confirmDialog'
import { createButton } from './elements'
import type { IconName } from './icons'

interface FileBarOptions {
  /** 중단하면 창에서 받던 키와 경고를 그만둔다. */
  signal?: AbortSignal
  /** 다른 파일을 열기 전에, 문서 밖에서 쓰던 것을 버려도 되는지 묻는다. false면 열지 않는다. */
  confirmOpen?: () => Promise<boolean>
}

/**
 * 파일을 열고 저장하는 버튼과 파일 이름, 저장 상태를 주어진 요소 안에 만든다.
 * 단축키를 받고, 저장하지 않은 변경이 있으면 창을 닫기 전에 브라우저가 경고하게 한다.
 */
export function createFileBar(
  element: HTMLElement,
  editor: Editor,
  files: FileAccess,
  { signal, confirmOpen }: FileBarOptions = {},
): DocumentFile {
  const documentFile = createDocumentFile(editor, files, createPrompts(editor))
  const run = (command: Command) => {
    void finishComposition(editor.view).then(async () => {
      if (command === 'open' && confirmOpen && !(await confirmOpen())) return
      await documentFile[command]()
    })
  }

  const addButton = (icon: IconName, label: string, title: string, command: Command) => {
    const button = createButton(label, () => run(command), icon)
    button.title = title
    element.append(button)
  }
  addButton('folder_open', '열기', '파일 열기 (Ctrl+O)', 'open')
  addButton('save', '저장', '파일에 저장 (Ctrl+S)', 'save')
  addButton(
    'save_edit',
    '다른 이름으로 저장',
    '위치와 이름을 새로 골라 저장 (Ctrl+Shift+S)',
    'saveAs',
  )
  // 버튼을 눌러도 편집기의 커서가 사라지지 않게 한다.
  element.addEventListener('mousedown', (event) => event.preventDefault())

  const info = document.createElement('div')
  info.className = 'file-info'
  const name = document.createElement('div')
  name.className = 'file-name'
  const status = document.createElement('div')
  status.setAttribute('role', 'status')
  info.append(name, status)
  element.append(info)

  const update = () => {
    const state = documentFile.getState()
    const fileName = state.file?.ref.name ?? '새 문서'
    const statusText = describe(state, new Date())
    if (name.textContent !== fileName) name.textContent = name.title = fileName
    if (status.textContent !== statusText) status.textContent = statusText
    status.className = state.isDirty ? 'file-status unsaved' : 'file-status'
  }
  documentFile.onChange(update)
  update()

  // 편집기 밖에 초점이 있거나 한글을 조합하는 중에도 브라우저의 페이지 저장과 파일 열기를 막는다.
  window.addEventListener(
    'keydown',
    (event) => {
      const command = findCommand(event)
      if (!command) return
      event.preventDefault()
      // 창이 떠 있거나 복구본을 찾느라 화면을 막아 둔 동안에는 창 밖의 일을 하지 않는다.
      const isBlocked = event.repeat || document.querySelector('dialog[open], [inert]') !== null
      if (!isBlocked) run(command)
    },
    { capture: true, signal },
  )
  window.addEventListener(
    'beforeunload',
    (event) => {
      const { isDirty, isSaving } = documentFile.getState()
      if (isDirty || isSaving) event.preventDefault()
    },
    { signal },
  )
  return documentFile
}

type Command = 'open' | 'save' | 'saveAs'

/** 한글 입력 상태나 조합 중에는 `key`가 달라지므로 자판의 위치도 본다. */
function findCommand(event: KeyboardEvent): Command | null {
  if (!event.ctrlKey || event.altKey || event.metaKey) return null
  const isKey = (letter: string) =>
    event.code === `Key${letter}` || event.key.toUpperCase() === letter
  if (isKey('S')) return event.shiftKey ? 'saveAs' : 'save'
  return isKey('O') && !event.shiftKey ? 'open' : null
}

function describe({ file, isDirty, isSaving }: DocumentFileState, now: Date): string {
  if (isSaving) return '저장하는 중…'
  if (!file) return isDirty ? '저장하지 않은 변경이 있습니다' : '아직 저장하지 않았습니다'
  const change = isDirty ? '저장하지 않은 변경이 있습니다' : '모두 저장했습니다'
  return `${change} · 마지막 저장 ${formatTime(file.savedAt, now)}`
}

/** 오늘이면 시각만, 아니면 날짜도 적는다. */
export function formatTime(time: Date, now: Date): string {
  const isThisYear = time.getFullYear() === now.getFullYear()
  const isToday = time.toDateString() === now.toDateString()
  return new Intl.DateTimeFormat('ko-KR', {
    ...(!isThisYear && { year: 'numeric' }),
    ...(!isToday && { month: 'long', day: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
  }).format(time)
}

function createPrompts(editor: Editor) {
  const confirm = (label: string, message: string, confirmLabel: string) =>
    new Promise<boolean>((resolve) => {
      openConfirmDialog({
        label,
        message,
        confirmLabel,
        onClose: (confirmed) => {
          editor.view.focus()
          resolve(confirmed)
        },
      })
    })

  return {
    confirmDiscard: () =>
      confirm(
        '저장하지 않은 변경',
        '저장하지 않은 변경이 있습니다. 다른 파일을 열면 그 변경은 사라집니다.',
        '저장하지 않고 열기',
      ),
    confirmOverwrite: (fileName: string) =>
      confirm(
        '다른 곳에서 바뀐 파일',
        `'${fileName}' 파일이 다른 곳에서 바뀌었습니다. 덮어쓰면 그곳에서 바꾼 내용은 사라집니다.\n둘 다 남기려면 [취소]를 누른 다음 [다른 이름으로 저장]을 눌러 주세요.`,
        '덮어쓰기',
      ),
    notify: (message: string) =>
      new Promise<void>((resolve) => {
        openNoticeDialog('파일 안내', message, () => {
          editor.view.focus()
          resolve()
        })
      }),
  }
}
