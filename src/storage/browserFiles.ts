import { FILE_EXTENSION } from './documentFormat'
import { FileError, type FileAccess, type FileErrorReason, type FileRef } from './fileAccess'

/** Chrome에는 있지만 TypeScript의 DOM 타입에는 아직 없는 기능 */
interface PickerOptions {
  /** 이 이름으로 마지막에 쓴 폴더를 기억한다. */
  id: string
  types: { description: string; accept: Record<string, string[]> }[]
  excludeAcceptAllOption?: boolean
  startIn?: FileSystemFileHandle
  suggestedName?: string
}

declare global {
  interface Window {
    showOpenFilePicker?: (options: PickerOptions) => Promise<FileSystemFileHandle[]>
    showSaveFilePicker?: (options: PickerOptions) => Promise<FileSystemFileHandle>
  }
  interface FileSystemFileHandle {
    requestPermission: (descriptor: { mode: 'readwrite' }) => Promise<PermissionState>
  }
}

const PICKER_OPTIONS: PickerOptions = {
  id: 'example-editor',
  types: [
    { description: '예문 편집기 문서', accept: { 'application/x-yemun': [FILE_EXTENSION] } },
  ],
}

const REASONS: Readonly<Record<string, FileErrorReason>> = {
  NotFoundError: 'notFound',
  NotAllowedError: 'blocked',
  SecurityError: 'blocked',
  NoModificationAllowedError: 'locked',
  QuotaExceededError: 'full',
}

/** Chrome의 File System Access API로 파일을 다룬다. `FileRef`는 모두 `FileSystemFileHandle`이다. */
export const browserFiles: FileAccess = {
  chooseToOpen: () =>
    choose(async () => {
      if (!window.showOpenFilePicker) throw new FileError('unsupported')
      const [file] = await window.showOpenFilePicker(PICKER_OPTIONS)
      return file ?? null
    }),

  chooseToSave: (suggestedName, current) =>
    choose(async () => {
      if (!window.showSaveFilePicker) throw new FileError('unsupported')
      return window.showSaveFilePicker({
        ...PICKER_OPTIONS,
        suggestedName,
        // '모든 파일'을 고를 수 있으면 확장자가 빠진 이름으로 저장될 수 있다.
        excludeAcceptAllOption: true,
        ...(current && { startIn: toHandle(current) }),
      })
    }),

  requestWrite: (file) =>
    translateErrors(async () => {
      const permission = await toHandle(file).requestPermission({ mode: 'readwrite' })
      // 사이트 설정에서 막아 두면 묻지도 않고 거부된다. 까닭을 알리지 않으면 왜 저장되지 않는지 알 수 없다.
      if (permission === 'denied') throw new FileError('blocked')
      return permission === 'granted'
    }),

  read: (file) =>
    translateErrors(async () => {
      const contents = await toHandle(file).getFile()
      const bytes = await contents.arrayBuffer()
      return { text: decode(bytes), modifiedAt: new Date(contents.lastModified) }
    }),

  write: (file, text) =>
    translateErrors(async () => {
      // 브라우저는 임시 파일에 쓰고 `close`가 끝날 때 원래 파일과 바꾼다. 그 전에 실패하면 원래 파일이 남는다.
      const writable = await toHandle(file).createWritable()
      try {
        await writable.write(text)
        await writable.close()
      } catch (error) {
        await writable.abort().catch(() => {})
        throw error
      }
    }),

  isSame: (a, b) => translateErrors(() => toHandle(a).isSameEntry(toHandle(b))),
}

function toHandle(file: FileRef): FileSystemFileHandle {
  return file as FileSystemFileHandle
}

/** 선택 창에서 사용자가 그만둔 것은 오류가 아니라 null로 돌려준다. */
async function choose(pick: () => Promise<FileRef | null>): Promise<FileRef | null> {
  return translateErrors(async () => {
    try {
      return await pick()
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return null
      throw error
    }
  })
}

async function translateErrors<Result>(action: () => Promise<Result>): Promise<Result> {
  try {
    return await action()
  } catch (error) {
    if (error instanceof FileError) throw error
    const reason = error instanceof DOMException ? REASONS[error.name] : undefined
    throw new FileError(reason ?? 'unknown', { cause: error })
  }
}

/** 망가진 글자를 다른 글자로 바꾸어 읽지 않는다. 그대로 저장하면 원래 글자를 잃기 때문이다. */
function decode(bytes: ArrayBuffer): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}
