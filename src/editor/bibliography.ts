import type { Editor } from '@tiptap/core'
import { Document } from '@tiptap/extension-document'
import { isHistoryTransaction } from '@tiptap/pm/history'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import { DocAttrStep, Transform } from '@tiptap/pm/transform'
import { isSourceList, type Source } from '../bibliography/source'
import { dispatchAlone, startAction } from './exampleCommands'
import { createId } from './exampleIds'

const ATTRIBUTE = 'bibliography'

/** 편집기가 문서를 새로 받을 때마다 달라지는 표시 */
const documentKey = new PluginKey<object>('bibliographyDocument')

/**
 * 참고문헌을 함께 담는 문서. 문헌은 넣은 순서대로 문서 노드의 속성에 둔다.
 * 그래서 저장, 저장하지 않은 변경, 복구본, 실행 취소가 본문의 편집과 같은 길을 쓴다.
 */
export const DocumentWithBibliography = Document.extend({
  addAttributes() {
    return {
      [ATTRIBUTE]: {
        default: [],
        rendered: false,
        // 파일을 읽을 때 담을 수 없는 문헌이 있으면 버리지 않고 열기를 거절하게 한다.
        validate: (value: unknown) => {
          if (!isSourceList(value)) throw new RangeError('읽을 수 없는 참고문헌이 있습니다.')
        },
      },
    }
  },

  /** 문헌만 되돌리거나 다시 실행할 때는 커서가 그때의 자리로 돌아가지 않게 한다. */
  dispatchTransaction({ transaction, next }) {
    if (isHistoryTransaction(transaction) && isBibliographyOnly(transaction)) {
      keepCursor(transaction, this.editor.state)
    }
    next(transaction)
  },

  addProseMirrorPlugins() {
    return [
      new Plugin<object>({
        key: documentKey,
        state: { init: () => ({}), apply: (_tr, value) => value },
      }),
    ]
  },
})

/** 문서의 문헌. 넣은 순서대로다. 바뀌지 않았으면 늘 같은 배열이다. */
export function getSources(state: EditorState): readonly Source[] {
  return readSources(state.doc)
}

/** `getSources`와 같다. 편집기의 상태 없이 문서에서 바로 읽는다. */
export function readSources(doc: ProseMirrorNode): readonly Source[] {
  return doc.attrs[ATTRIBUTE]
}

/** 지금 문서를 가리키는 표시. 파일을 열거나 복구해서 문서가 통째로 바뀌면 달라진다. */
export function getDocumentKey(state: EditorState): object | undefined {
  return documentKey.getState(state)
}

/** 같은 id의 문헌을 바꾼다. 없으면 새로 넣는다. */
export function putSource(editor: Editor, source: Source) {
  const sources = getSources(editor.state)
  const isKnown = sources.some(({ id }) => id === source.id)
  setSources(
    editor,
    isKnown ? sources.map((one) => (one.id === source.id ? source : one)) : [...sources, source],
  )
}

/** 인용하지 않은 문헌을 참고문헌 목록에 넣기로 표시하거나 표시를 없앤다. */
export function markListed(editor: Editor, id: string, isListed: boolean) {
  const source = getSources(editor.state).find((one) => one.id === id)
  if (!source) return
  const { alwaysListed: _previous, ...rest } = source
  putSource(editor, isListed ? { ...rest, alwaysListed: true } : rest)
}

export function removeSource(editor: Editor, id: string) {
  setSources(
    editor,
    getSources(editor.state).filter((source) => source.id !== id),
  )
}

/** 글, 커서, 선택은 그대로 두고 문헌만 바꾼다. 앞뒤의 입력과 따로 실행 취소된다. */
function setSources({ view }: Editor, sources: readonly Source[]) {
  const tr = startAction(view.state).setDocAttribute(ATTRIBUTE, sources)
  dispatchAlone(view, keepCursor(tr, view.state))
}

/** 문헌만 바꾼 편집인지 본다. */
export function isBibliographyOnly({ steps }: Transaction): boolean {
  return steps.length > 0 && steps.every((step) => step instanceof DocAttrStep)
}

/** 선택과, 다음에 쓸 글의 글자 모양을 지금 그대로 둔다. */
function keepCursor(tr: Transaction, { selection, storedMarks }: EditorState): Transaction {
  return tr.setSelection(selection.map(tr.doc, tr.mapping)).setStoredMarks(storedMarks)
}

/** 파일에서 읽은 문서에서 비어 있거나 앞의 것과 겹치는 문헌의 id를 새로 발급한다. */
export function renewSourceIds(doc: ProseMirrorNode): { doc: ProseMirrorNode; count: number } {
  const seen = new Set<string>()
  let count = 0
  const sources = readSources(doc).map((source) => {
    const isUnique = source.id !== '' && !seen.has(source.id)
    seen.add(source.id)
    if (isUnique) return source
    count++
    return { ...source, id: createId() }
  })
  if (count === 0) return { doc, count }
  return { doc: new Transform(doc).setDocAttribute(ATTRIBUTE, sources).doc, count }
}
