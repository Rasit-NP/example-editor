import { parseStoredSettings, toStoredSettings, type DocumentSettings } from './documentSettings'

/** 문서 파일의 확장자 */
export const FILE_EXTENSION = '.yemun'

const FORMAT = 'example-editor'
/**
 * 예전 프로그램이 읽을 수 없게 형식을 바꿀 때마다 올리고, `parseDocument`에서 이전 버전도 읽게 한다.
 * - 1: 참조가 하나만 가리킨다 (`targetId`).
 * - 2: 참조가 여럿을 가리킨다 (`targetIds`). 묶음·범위 참조 (D-68).
 * - 3: 문서에 참고문헌을 함께 담는다 (`attrs.bibliography`). 참고문헌 관리 (D-82).
 */
const VERSION = 3

export interface StoredDocument {
  /** 문서 내용의 JSON. 편집기가 읽을 수 있는 내용인지는 `readDocument`에서 본다. */
  document: unknown
  /** 파일에 적힌 표기 설정. 읽을 수 없으면 null이다. */
  settings: Readonly<DocumentSettings> | null
}

/** 문서 파일로 읽을 수 없는 까닭. `message`는 사용자에게 그대로 보여 준다. */
export class DocumentFormatError extends Error {}

/** 문서 파일에 쓸 글을 만든다. 번호와 참조의 글자는 문서 내용에 없으므로 담기지 않는다. */
export function serializeDocument(document: object, settings: Readonly<DocumentSettings>): string {
  const stored = toStoredSettings(settings)
  return JSON.stringify({ format: FORMAT, version: VERSION, settings: stored, document })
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
  if (version !== 1 && version !== 2 && version !== VERSION) {
    throw new DocumentFormatError('파일이 망가졌습니다.')
  }
  return {
    document: upgradeDocument(document, version),
    settings: parseStoredSettings(settings),
  }
}

/** 이전 버전의 문서 내용을 지금의 모양으로 바꾼다. */
function upgradeDocument(document: unknown, version: number): unknown {
  if (version === 1) return addBibliography(upgradeReferences(document))
  return version === 2 ? addBibliography(document) : document
}

/** 참고문헌이 없던 문서에 빈 목록을 더한다. 문서의 속성이 이미 있으면 읽을 수 없는 내용이므로 그대로 둔다. */
function addBibliography(document: unknown): unknown {
  if (typeof document !== 'object' || document === null || Object.hasOwn(document, 'attrs')) {
    return document
  }
  return { ...document, attrs: { bibliography: [] } }
}

/**
 * 하나만 가리키던 참조(`targetId`)를 여럿을 가리키는 모양(`targetIds`)으로 바꾼 JSON을 돌려준다.
 * 버전 1 파일과, 이 버전이 나오기 전에 열어 둔 탭에서 복사한 내용에 쓴다. 받은 값은 바꾸지 않는다.
 * 그 밖의 것은 그대로 두므로, 읽을 수 없는 내용은 편집기가 읽을 때 가려진다.
 */
export function upgradeReferences(json: unknown): unknown {
  if (Array.isArray(json)) return json.map(upgradeReferences)
  if (typeof json !== 'object' || json === null) return json
  const node = json as Record<string, unknown>
  const upgraded: Record<string, unknown> = { ...node }
  if (Array.isArray(node.content)) upgraded.content = node.content.map(upgradeReferences)

  const attrs = node.attrs as Record<string, unknown> | undefined
  if (node.type === 'reference' && typeof attrs === 'object' && attrs !== null) {
    const { targetId, ...rest } = attrs
    if (Object.hasOwn(attrs, 'targetId') && (typeof targetId === 'string' || targetId === null)) {
      upgraded.attrs = { ...rest, targetIds: targetId === null ? [] : [targetId] }
    }
  }
  return upgraded
}

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text)
    return typeof value === 'object' ? (value as Record<string, unknown> | null) : null
  } catch {
    return null
  }
}
