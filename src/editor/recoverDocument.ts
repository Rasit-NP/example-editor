import type { Editor } from '@tiptap/core'
import type { DocumentFile } from '../storage/documentFile'
import { startRecovery } from '../storage/recovery'
import type { RecoveryCopy, RecoveryStore } from '../storage/recoveryStore'
import { openChoiceDialog, openNoticeDialog } from './confirmDialog'
import { formatTime } from './fileBar'

/**
 * 앱을 열 때 남아 있는 복구본을 창으로 묻고, 그다음부터 이 탭의 복구본을 남기게 한다.
 * 복구본을 찾고 묻는 동안 쓴 글이 복구한 문서에 덮이지 않게, 끝날 때까지 `screen`의 입력을 막는다.
 */
export async function recoverDocument(
  editor: Editor,
  documentFile: DocumentFile,
  store: RecoveryStore,
  screen: readonly HTMLElement[],
): Promise<void> {
  let isAsked = false
  for (const element of screen) element.setAttribute('inert', '')
  await startRecovery(editor, documentFile, store, {
    confirmRestore: (copy) => {
      isAsked = true
      return new Promise((resolve) => {
        openChoiceDialog({
          label: '저장하지 않은 문서',
          message: describe(copy, new Date()),
          acceptLabel: '복구하기',
          rejectLabel: '버리기',
          onClose: resolve,
        })
      })
    },
    notify: (message) =>
      new Promise((resolve) => openNoticeDialog('복구 안내', message, resolve)),
  })
  for (const element of screen) element.removeAttribute('inert')
  if (isAsked) editor.view.focus()
}

function describe({ file, keptAt }: RecoveryCopy, now: Date): string {
  return [
    '지난번에 저장하지 않고 닫힌 문서가 있습니다. 복구할까요?',
    '',
    `파일: ${file?.ref.name ?? '새 문서 (저장한 적 없음)'}`,
    `마지막으로 편집한 때: ${formatTime(keptAt, now)}`,
    '',
    file
      ? '[버리기]를 누르면 저장하지 않은 변경은 되찾을 수 없습니다. 파일에 저장된 내용은 그대로 있습니다.'
      : '[버리기]를 누르면 이 문서는 되찾을 수 없습니다.',
  ].join('\n')
}
