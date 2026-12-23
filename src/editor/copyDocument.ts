import type { Editor } from '@tiptap/core'
import { getBrokenCitations, getCitableSources } from './citationDisplay'
import { writeClipboard } from './clipboard'
import { finishComposition } from './composition'
import { openConfirmDialog, openNoticeDialog } from './confirmDialog'
import { getBrokenReferences, getNumbering, getNumberingSettings } from './exampleNumbering'

/**
 * 문서 전체와 참고문헌 목록을 한글에 붙일 글로 복사한다. 복사했으면 true다.
 * 오류 참조나 인용이 있으면 먼저 묻고, 복사하지 못하면 창을 띄워 알린다. 문서와 선택은 바꾸지 않는다.
 */
export async function copyDocument(editor: Editor): Promise<boolean> {
  const { view } = editor
  await finishComposition(view)

  const references = getBrokenReferences(view.state).length
  const citations = getBrokenCitations(view.state).length
  if (references + citations > 0 && !(await confirmBroken(editor, references, citations))) {
    return false
  }

  const { state } = view
  const isCopied = copyWith((data) =>
    writeClipboard(
      data,
      state.doc.children,
      getNumbering(state),
      getNumberingSettings(state),
      getCitableSources(state),
      true,
    ),
  )
  if (!isCopied) {
    openNoticeDialog('복사 안내', '복사하지 못했습니다. [전체 복사]를 다시 눌러 주세요.', () =>
      view.focus(),
    )
  }
  return isCopied
}

function confirmBroken(
  { view }: Editor,
  references: number,
  citations: number,
): Promise<boolean> {
  const name = citations === 0 ? '오류 참조' : references === 0 ? '오류 인용' : '오류 참조와 인용'
  const particle = citations === 0 ? '가' : '이'
  return new Promise((resolve) => {
    openConfirmDialog({
      label: name,
      message: `${name}${particle} ${references + citations}개 있습니다. 그대로 복사하면 그 자리에 (??)가 들어갑니다.`,
      confirmLabel: '그대로 복사',
      onClose: (confirmed) => {
        view.focus()
        resolve(confirmed)
      },
    })
  })
}

/**
 * 브라우저에 복사를 시키고, 그때 오는 이벤트에서 클립보드에 담을 내용을 정한다. 담았으면 true다.
 * `navigator.clipboard.write`를 쓰지 않아야 Ctrl+C와 같은 HTML이 브라우저가 고치지 않은 채로 들어간다.
 */
function copyWith(write: (data: DataTransfer) => void): boolean {
  let isWritten = false
  const handleCopy = (event: ClipboardEvent) => {
    // 편집기가 선택한 것만 담지 않게, 편집기보다 먼저 받아서 끝낸다.
    event.stopImmediatePropagation()
    if (!event.clipboardData) return
    event.preventDefault()
    write(event.clipboardData)
    isWritten = true
  }
  window.addEventListener('copy', handleCopy, { capture: true })
  try {
    return document.execCommand('copy') && isWritten
  } catch {
    return false
  } finally {
    window.removeEventListener('copy', handleCopy, { capture: true })
  }
}
