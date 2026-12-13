import type { NumberingSettings } from '../numbering/numbering'
import { parseNumberingSettings } from '../numbering/settings'

/** 문서 파일의 확장자 */
export const FILE_EXTENSION = '.yemun'

const FORMAT = 'example-editor'
/** 예전 프로그램이 읽을 수 없게 형식을 바꿀 때마다 올리고, `parseDocument`에서 이전 버전도 읽게 한다. */
const VERSION = 1

export interface StoredDocument {
  /** 문서 내용의 JSON. 편집기가 읽을 수 있는 내용인지는 `readDocument`에서 본다. */
  document: unknown
  /** 파일에 적힌 표기 설정. 읽을 수 없으면 null이다. */
  settings: Readonly<NumberingSettings> | null
}

/** 문서 파일로 읽을 수 없는 까닭. `message`는 사용자에게 그대로 보여 준다. */
export class DocumentFormatError extends Error {}

/** 문서 파일에 쓸 글을 만든다. 번호와 참조의 글자는 문서 내용에 없으므로 담기지 않는다. */
export function serializeDocument(document: object, settings: Readonly<NumberingSettings>): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, settings, document })
}

/** 문서 파일의 글을 읽는다. 글로 읽을 수 없는 파일이면 `text`가 null이다. */
export function parseDocument(text: string | null): StoredDocument {
  if (text === '') throw new DocumentFormatError('파일이 비어 있습니다.')
  const file = text === null ? null : parseObject(text)
  if (file?.format !== FORMAT) {
    throw new DocumentFormatError('예문 편집기의 문서가 아니거나 파일이 망가졌습니다.')
  }

  const { version, settings, document } = file
  if (typeof version === 'number' && version > VERSION) {
    throw new DocumentFormatError(
      '더 새로운 예문 편집기에서 저장한 파일입니다. 이 페이지를 새로 고친 다음 다시 열어 주세요.',
    )
  }
  if (version !== VERSION) throw new DocumentFormatError('파일이 망가졌습니다.')
  return { document, settings: parseNumberingSettings(settings) }
}

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text)
    return typeof value === 'object' ? (value as Record<string, unknown> | null) : null
  } catch {
    return null
  }
}
