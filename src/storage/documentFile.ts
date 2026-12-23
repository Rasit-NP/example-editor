import type { Editor } from '@tiptap/core'
import {
  getContent,
  isSameContent,
  readDocument,
  replaceContent,
  type DocumentContent,
} from '../editor/documentContent'
import { adjustJosa } from '../editor/josaAdjust'
import {
  DocumentFormatError,
  FILE_EXTENSION,
  parseDocument,
  serializeDocument,
} from './documentFormat'
import { DEFAULT_DOCUMENT_SETTINGS } from './documentSettings'
import { FileError, type FileAccess, type FileErrorReason, type FileRef } from './fileAccess'

/** 사용자에게 묻거나 알리는 방법 */
export interface FilePrompts {
  /** 저장하지 않은 변경을 버리고 다른 파일을 열지 묻는다. */
  confirmDiscard: () => Promise<boolean>
  /** 다른 곳에서 바뀐 파일에 덮어쓸지 묻는다. */
  confirmOverwrite: (fileName: string) => Promise<boolean>
  notify: (message: string) => Promise<void>
}

export interface OpenedFile {
  ref: FileRef
  /** 마지막으로 읽거나 쓴 파일의 글. 지금의 파일과 다르면 그사이에 다른 곳에서 바뀐 것이다. */
  text: string | null
  /** 파일이 마지막으로 저장된 때. 다른 PC에서 저장한 것일 수도 있다. */
  savedAt: Date
}

export interface DocumentFileState {
  /** 지금 문서의 파일. 한 번도 저장하지 않은 새 문서면 null이다. */
  file: Readonly<OpenedFile> | null
  /** 파일에 없는 변경이 있는지. 새 문서는 처음 상태에서 바뀌었는지 본다. */
  isDirty: boolean
  isSaving: boolean
}

export interface DocumentFile {
  getState: () => DocumentFileState
  /** 파일, 변경 여부, 저장 중인지가 바뀔 때마다 알린다. */
  onChange: (listener: () => void) => void
  open: () => Promise<void>
  save: () => Promise<void>
  saveAs: () => Promise<void>
  /**
   * 파일에 저장하지 못하고 남은 문서를 저장하지 않은 변경으로 되살린다. 파일은 읽거나 쓰지 않는다.
   * 읽을 수 없는 글이면 `DocumentFormatError`를 던지고 지금 문서를 그대로 둔다.
   * `file`은 그 문서를 쓰던 파일이다. 저장할 때 그 파일이 마지막으로 본 것과 다르면 묻는다.
   */
  restore: (text: string, file: Readonly<OpenedFile> | null) => void
}

const NEW_FILE_NAME = `새 문서${FILE_EXTENSION}`

const REASONS: Readonly<Record<FileErrorReason, string>> = {
  notFound: '파일을 찾을 수 없습니다. 지웠거나 다른 곳으로 옮겼거나 이름을 바꾼 것 같습니다.',
  blocked:
    'Chrome이 이 파일을 쓰지 못하게 막고 있습니다. 주소 표시줄 왼쪽의 사이트 정보에서 파일 수정이 차단되어 있는지 확인해 주세요.',
  locked: '다른 프로그램이 이 파일을 쓰고 있습니다. 잠시 뒤에 다시 해 주세요.',
  full: '저장할 공간이 부족합니다.',
  unsupported: '이 브라우저에서는 파일을 열거나 저장할 수 없습니다. PC의 Chrome에서 열어 주세요.',
  unknown: '파일을 읽거나 쓰는 중에 문제가 생겼습니다.',
}

/**
 * 편집기의 문서를 파일로 열고 저장하며, 파일에 없는 변경이 있는지 지켜본다.
 * 화면은 없다. 물을 것은 `prompts`에 맡긴다.
 *
 * 여는 중이거나 저장하는 중에는 다른 일을 시작하지 않는다.
 */
export function createDocumentFile(
  editor: Editor,
  files: FileAccess,
  prompts: FilePrompts,
): DocumentFile {
  let file: OpenedFile | null = null
  /** 파일에 들어 있는 내용. 파일이 화면의 문서와 확실히 다르거나 없어졌으면 null이다. */
  let saved: DocumentContent | null = getContent(editor)
  let isBusy = false
  let isSaving = false
  /** 파일에 쓰는 동안 [저장]을 또 눌렀는지 */
  let isSaveRequested = false

  const listeners = new Set<() => void>()
  const isDirty = () => saved === null || !isSameContent(saved, getContent(editor))
  const notifyChange = () => {
    for (const listener of listeners) listener()
  }
  editor.on('transaction', notifyChange)

  const run = async (action: () => Promise<unknown>) => {
    if (isBusy) return
    isBusy = true
    try {
      await action()
    } finally {
      isBusy = false
      notifyChange()
    }
  }

  const open = async () => {
    let discarded: DocumentContent | null = null
    /** 쓰던 문서를 버려도 되는지 본다. 파일을 읽는 동안 더 쓴 것이 있으면 다시 묻는다. */
    const canDiscard = async () => {
      while (isDirty()) {
        const content = getContent(editor)
        if (discarded && isSameContent(discarded, content)) return true
        if (!(await prompts.confirmDiscard())) return false
        discarded = content
      }
      return true
    }

    if (!(await canDiscard())) return
    let name = ''
    try {
      const ref = await files.chooseToOpen()
      if (!ref) return
      name = ref.name
      const { text, modifiedAt } = await files.read(ref)
      const { content, renewedIds, renewedSourceIds, hasSettings, isJosaAdjusted } = readContent(
        editor,
        text,
      )
      if (!(await canDiscard())) return

      const isRepaired = renewedIds > 0 || renewedSourceIds > 0 || !hasSettings
      replaceContent(editor, content)
      file = { ref, text, savedAt: modifiedAt }
      // 조사를 고친 것은 따로 알리지 않고 저장하지 않은 변경으로만 남긴다.
      saved = isRepaired || isJosaAdjusted ? null : getContent(editor)
      notifyChange()

      const repairs: string[] = []
      if (renewedIds > 0) {
        repairs.push(
          `서로 구별할 수 없는 예문이나 하위 예문이 ${renewedIds}개 있어서 구별되게 고쳤습니다. 글은 그대로이지만, 참조가 맞는 예문을 가리키는지 확인해 주세요.`,
        )
      }
      if (renewedSourceIds > 0) {
        repairs.push(
          `서로 구별할 수 없는 참고문헌이 ${renewedSourceIds}개 있어서 구별되게 고쳤습니다. 참고문헌의 내용은 그대로입니다.`,
        )
      }
      if (!hasSettings) {
        repairs.push('번호, 참조, 인용의 표기 설정을 읽을 수 없어서 기본 설정으로 열었습니다.')
      }
      if (isRepaired) await prompts.notify([`'${name}' 파일을 열었습니다.`, ...repairs].join('\n'))
    } catch (error) {
      const title = name ? `'${name}' 파일을 열지 못했습니다.` : '파일을 열지 못했습니다.'
      await prompts.notify([title, explain(error), '쓰던 문서는 그대로 있습니다.'].join('\n'))
    }
  }

  /** 지금의 내용을 파일에 쓴다. 쓰는 동안 편집한 것은 저장하지 않은 변경으로 남는다. */
  const write = async (ref: FileRef) => {
    const content = getContent(editor)
    const text = serializeDocument(content.doc.toJSON(), content.settings)
    isSaving = true
    isSaveRequested = false
    notifyChange()
    try {
      await files.write(ref, text)
      file = { ref, text, savedAt: new Date() }
      saved = content
    } finally {
      isSaving = false
      notifyChange()
    }
  }

  /** 열어 둔 파일에 덮어쓴다. 사용자가 그만두면 false다. */
  const saveToFile = async ({ ref, text }: OpenedFile): Promise<boolean> => {
    // 허용 창은 사용자가 누른 직후에만 뜨므로 시간이 걸릴 수 있는 일보다 먼저 한다.
    if (!(await files.requestWrite(ref))) return false
    let known = text
    for (;;) {
      const current = await files.read(ref)
      if (current.text === known) break
      // 화면의 문서는 이제 어느 파일에도 없으므로, 그만두면 저장하지 않은 변경으로 남는다.
      saved = null
      notifyChange()
      if (!(await prompts.confirmOverwrite(ref.name))) return false
      // 묻는 동안 또 바뀌었으면 다시 묻는다.
      known = current.text
    }
    await write(ref)
    return true
  }

  /** 새로 고른 파일에 저장한다. 사용자가 그만두면 false다. */
  const saveToNewFile = async (onChoose: (ref: FileRef) => void): Promise<boolean> => {
    const ref = await files.chooseToSave(file?.ref.name ?? NEW_FILE_NAME, file?.ref)
    if (!ref) return false
    onChoose(ref)
    if (file && (await files.isSame(ref, file.ref))) {
      // 열어 둔 파일을 다시 골랐다. 이미 비워졌으므로 쓰다가 실패하면 저장된 내용이 없다.
      file = { ...file, text: '' }
      saved = null
    }
    await write(ref)
    return true
  }

  const save = async (toNewFile: boolean) => {
    let name = file?.ref.name
    const saveOnce = (isNew: boolean) =>
      isNew || !file ? saveToNewFile((ref) => (name = ref.name)) : saveToFile(file)
    try {
      let isDone = await saveOnce(toNewFile)
      while (isDone && isSaveRequested && isDirty()) isDone = await saveOnce(false)
    } catch (error) {
      // 파일이 없어졌으면 화면의 문서가 하나뿐인 원고다.
      if (error instanceof FileError && error.reason === 'notFound') saved = null
      await prompts.notify(
        [
          name ? `'${name}' 파일에 저장하지 못했습니다.` : '저장하지 못했습니다.',
          explain(error),
          '저장하지 않은 내용은 이 화면에만 있습니다. 창을 닫지 말고 다시 저장하거나, [다른 이름으로 저장]으로 다른 곳에 저장해 주세요.',
        ].join('\n'),
      )
    }
  }

  return {
    getState: () => ({ file, isDirty: isDirty(), isSaving }),
    onChange: (listener) => listeners.add(listener),
    open: () => run(open),
    save: () => {
      if (isSaving) isSaveRequested = true
      return run(() => save(false))
    },
    saveAs: () => run(() => save(true)),
    restore: (text, restoredFile) => {
      const { content } = readContent(editor, text)
      replaceContent(editor, content)
      file = restoredFile
      saved = null
      notifyChange()
    },
  }
}

/**
 * 파일에 적힌 글을 문서로 읽는다. 구별할 수 없는 id와 읽을 수 없는 설정은 고치고 알린다.
 * 참조 뒤의 틀린 조사도 고친다.
 */
function readContent(
  editor: Editor,
  text: string | null,
): {
  content: DocumentContent
  renewedIds: number
  renewedSourceIds: number
  hasSettings: boolean
  isJosaAdjusted: boolean
} {
  const { document, settings } = parseDocument(text)
  const read = readDocument(editor.schema, document)
  if (!read) throw new DocumentFormatError('파일에 읽을 수 없는 내용이 있습니다.')
  const usedSettings = settings ?? DEFAULT_DOCUMENT_SETTINGS
  const doc = adjustJosa(read.doc, usedSettings.numbering)
  return {
    content: { doc, settings: usedSettings },
    renewedIds: read.renewedIds,
    renewedSourceIds: read.renewedSourceIds,
    hasSettings: settings !== null,
    isJosaAdjusted: doc !== read.doc,
  }
}

function explain(error: unknown): string {
  if (error instanceof DocumentFormatError) return error.message
  if (error instanceof FileError && error.reason !== 'unknown') return REASONS[error.reason]
  console.error(error)
  return REASONS.unknown
}
