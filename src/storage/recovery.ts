import type { Editor } from '@tiptap/core'
import { getContent, type DocumentContent } from '../editor/documentContent'
import type { DocumentFile, OpenedFile } from './documentFile'
import { serializeDocument } from './documentFormat'
import { isSameDocumentSettings } from './documentSettings'
import type { RecoveryCopy, RecoverySlot, RecoveryStore } from './recoveryStore'

export interface RecoveryPrompts {
  /** 남아 있는 복구본을 복구할지 묻는다. false면 버린다. */
  confirmRestore: (copy: RecoveryCopy) => Promise<boolean>
  notify: (message: string) => Promise<void>
}

/**
 * 꺼진 탭이 남긴 복구본이 있으면 복구할지 묻고, 그다음부터 이 탭의 복구본을 남긴다.
 * 끝날 때까지 사용자가 문서를 고치지 못하게 해야 한다.
 * 실패해도 편집과 파일 저장은 할 수 있으므로 오류를 던지지 않는다.
 */
export async function startRecovery(
  editor: Editor,
  documentFile: DocumentFile,
  store: RecoveryStore,
  prompts: RecoveryPrompts,
): Promise<void> {
  /** 이번에 이미 물은 복구본. 버리거나 복구하지 못했어도 다시 묻지 않는다. */
  const asked = new Set<string>()
  let restored: RecoverySlot | null = null
  try {
    restored = await restoreAbandoned(documentFile, store, prompts, asked)
  } catch (error) {
    console.error('남아 있는 복구본을 찾지 못했습니다.', error)
  }

  try {
    // 복구했으면 복구본의 자리를 이어받는다. 다음 편집이 덮어쓸 때까지 복구본이 그대로 남는다.
    const slot = restored ?? (await store.create())
    keepRecoveryCopy(editor, documentFile, slot, restored !== null)
    const count = restored ? await store.countAbandoned(asked) : 0
    if (count > 0) {
      await prompts.notify(
        `저장하지 않은 문서가 ${count}개 더 남아 있습니다.\n새 탭에서 이 페이지를 열면 이어서 복구할 수 있습니다.`,
      )
    }
  } catch (error) {
    console.error('복구본을 남길 준비를 하지 못했습니다.', error)
  }
}

/** 복구본을 하나씩 물어서 복구한 것의 자리를 돌려준다. 복구한 것이 없으면 null이다. */
async function restoreAbandoned(
  documentFile: DocumentFile,
  store: RecoveryStore,
  prompts: RecoveryPrompts,
  asked: Set<string>,
): Promise<RecoverySlot | null> {
  for (;;) {
    const found = await store.claim(asked)
    if (!found) return null
    const { slot, copy } = found
    asked.add(slot.id)

    if (await prompts.confirmRestore(copy)) {
      try {
        documentFile.restore(copy.text, copy.file)
        return slot
      } catch (error) {
        console.error('문서를 복구하지 못했습니다.', error)
        await prompts.notify(
          '남아 있는 내용을 읽을 수 없어서 문서를 복구하지 못했습니다.\n지우지 않고 두었으므로 이 페이지를 다시 열면 다시 묻습니다.',
        )
      }
    } else {
      await slot.clear().catch((error) => console.error('복구본을 지우지 못했습니다.', error))
    }
    slot.release()
  }
}

/** 복구본을 남기지 못했을 때 다시 해 볼 때까지 기다리는 시간(ms) */
const RETRY_DELAY = 10_000

/** 어느 순간의 저장하지 않은 문서와 그 문서를 쓰던 파일 */
interface Unsaved extends DocumentContent {
  file: Readonly<OpenedFile> | null
}

/**
 * 저장하지 않은 변경이 있는 동안 편집할 때마다 복구본을 남기고, 없어지면 지운다.
 * 남기는 동안 더 편집한 것은 끝난 다음에 마지막 것만 남긴다.
 * `isKept`는 지금의 문서가 이미 `slot`에 남아 있다는 뜻이다.
 */
function keepRecoveryCopy(
  editor: Editor,
  documentFile: DocumentFile,
  slot: RecoverySlot,
  isKept: boolean,
) {
  const getUnsaved = (): Unsaved | null => {
    const { isDirty, file } = documentFile.getState()
    return isDirty ? { ...getContent(editor), file } : null
  }
  /** `slot`에 들어 있는 것. 남기거나 지우다가 실패해서 알 수 없으면 undefined다. */
  let kept: Unsaved | null | undefined = isKept ? getUnsaved() : null
  let isRunning = false
  let hasFailed = false
  let retryTimer: ReturnType<typeof setTimeout> | undefined

  const update = async () => {
    if (isRunning) return
    isRunning = true
    // 파일을 여는 도중에는 새 문서와 이전 파일이 짝지어져 보인다. 여는 일이 끝난 다음에 본다.
    await Promise.resolve()
    try {
      for (let unsaved = getUnsaved(); !isSame(kept, unsaved); unsaved = getUnsaved()) {
        kept = undefined
        if (unsaved) {
          const text = serializeDocument(unsaved.doc.toJSON(), unsaved.settings)
          await slot.write({ text, file: unsaved.file, keptAt: new Date() })
        } else {
          await slot.clear()
        }
        kept = unsaved
        hasFailed = false
      }
    } catch (error) {
      // 다시 할 때마다 같은 오류를 적지는 않는다.
      if (!hasFailed) console.error('복구본을 남기거나 지우지 못했습니다.', error)
      hasFailed = true
      // 그사이에 편집하면 바로 다시 하지만, 더 편집하지 않아도 마지막 내용이 남아야 한다.
      clearTimeout(retryTimer)
      retryTimer = setTimeout(() => void update(), RETRY_DELAY)
    } finally {
      isRunning = false
    }
  }
  documentFile.onChange(() => void update())
}

/** 문서, 설정, 파일은 모두 바뀌지 않는 값이므로 같은 것인지만 본다. */
function isSame(a: Unsaved | null | undefined, b: Unsaved | null): boolean {
  if (!a || !b) return a === b
  return a.doc === b.doc && isSameDocumentSettings(a.settings, b.settings) && a.file === b.file
}
