import type { Editor } from '@tiptap/core'
import type { Node as ProseMirrorNode, Schema } from '@tiptap/pm/model'
import { EditorState } from '@tiptap/pm/state'
import { isSameDocumentSettings, type DocumentSettings } from '../storage/documentSettings'
import { renewSourceIds } from './bibliography'
import { getBibliographySettings, setBibliographySettings } from './citationDisplay'
import { renewMissingIds } from './exampleIds'
import { getNumberingSettings, setNumberingSettings } from './exampleNumbering'

/** 어느 순간의 문서 내용과 표기 설정. 둘 다 바뀌지 않는 값이므로 그대로 들고 있어도 된다. */
export interface DocumentContent {
  doc: ProseMirrorNode
  settings: Readonly<DocumentSettings>
}

export function getContent({ state }: Editor): DocumentContent {
  return { doc: state.doc, settings: getDocumentSettings(state) }
}

/** 지금 쓰고 있는 표기 설정 전부 */
export function getDocumentSettings(state: EditorState): DocumentSettings {
  return { numbering: getNumberingSettings(state), bibliography: getBibliographySettings(state) }
}

/** 표기 설정을 바꾸고 화면에 바로 반영한다. 실행 취소 기록에 남기지 않는다. */
export function setDocumentSettings(editor: Editor, settings: Readonly<DocumentSettings>) {
  setNumberingSettings(editor, settings.numbering)
  setBibliographySettings(editor, settings.bibliography)
}

export function isSameContent(a: DocumentContent, b: DocumentContent): boolean {
  return a.doc.eq(b.doc) && isSameDocumentSettings(a.settings, b.settings)
}

/**
 * 파일에서 읽은 JSON을 문서로 바꾼다. 편집기가 그대로 담지 못하는 것이 하나라도 있으면 null이다.
 * 없거나 겹친 id는 새로 발급하고 그 개수를 예문과 하위 예문은 `renewedIds`로, 문헌은 `renewedSourceIds`로
 * 알린다. 글과 문헌의 내용은 바뀌지 않는다.
 */
export function readDocument(
  schema: Schema,
  json: unknown,
): { doc: ProseMirrorNode; renewedIds: number; renewedSourceIds: number } | null {
  try {
    const doc = schema.nodeFromJSON(json)
    doc.check()
    // 모르는 속성은 오류 없이 버려진다. 다시 JSON으로 바꾸어 빠진 것이 없는지 본다.
    if (doc.type !== schema.topNodeType || !isSameJson(doc.toJSON(), json)) return null
    const renewed = renewMissingIds(doc)
    const { doc: renewedDoc, count } = renewSourceIds(renewed.doc)
    return { doc: renewedDoc, renewedIds: renewed.count, renewedSourceIds: count }
  } catch {
    return null
  }
}

/**
 * 쓰던 문서를 다른 문서로 통째로 바꾼다. 실행 취소 기록도 새로 시작한다.
 * 편집이 아니라 편집기의 상태를 새로 만드는 것이므로, id가 바뀌거나 삭제 경고가 뜨지 않는다.
 */
export function replaceContent(editor: Editor, { doc, settings }: DocumentContent) {
  const { view } = editor
  // Chrome은 글자를 고친 기록을 따로 갖고 있어서, 오른쪽 단추 메뉴의 실행 취소로 그 자리의 글을 되돌린다.
  // 새 문서가 쓰던 요소를 다시 쓰면 새 문서의 글이 망가지므로, 화면의 요소를 모두 새로 만든다.
  editor.createNodeViews()
  view.updateState(EditorState.create({ doc, plugins: [...view.state.plugins] }))
  setDocumentSettings(editor, settings)
  // 상태를 바로 바꾸면 아무에게도 알리지 않는다. 도구 모음 등이 새 문서를 보게 한다.
  view.dispatch(view.state.tr)
  document.documentElement.scrollTop = 0
}

function isSameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const keys = Object.keys(left)
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && isSameJson(left[key], right[key]))
  )
}
