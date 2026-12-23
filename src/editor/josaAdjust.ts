import { Extension } from '@tiptap/core'
import { isHistoryTransaction } from '@tiptap/pm/history'
import type { Mark, Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Transform } from '@tiptap/pm/transform'
import type { EditorView } from '@tiptap/pm/view'
import { fixJosa, readFinalSound } from '../numbering/josa'
import {
  resolveReference,
  type Numbering,
  type NumberingSettings,
  type ReferenceSettings,
} from '../numbering/numbering'
import { getNumbering, getNumberingSettings, numberDocumentOutside } from './exampleNumbering'

/** 참조 바로 뒤에 붙은 낱말. 띄어쓰기나 참조, 줄바꿈 앞에서 끝난다. */
interface FollowingWord {
  /** 낱말 앞에 있는 참조가 가리키는 것 */
  targetIds: readonly string[]
  /** 낱말의 처음과 끝의 위치 */
  from: number
  to: number
}

/** 고칠 조사. `from`부터 `to` 앞까지를 `text`로 바꾸고 글자 모양은 `marks`를 쓴다. */
interface JosaFix {
  from: number
  to: number
  text: string
  marks: readonly Mark[]
}

const josaKey = new PluginKey('josaAdjust')
const aroundKey = new PluginKey('josaAdjustAround')

/** 커서나 선택이 걸친 낱말의 조사도 고치게 한다. 고른 참조가 가리키는 것을 바꿀 때 쓴다. */
export function fixJosaAround(tr: Transaction): Transaction {
  return tr.setMeta(aroundKey, true)
}

/**
 * 참조 바로 뒤에 붙은 조사를 참조를 읽은 소리에 맞춰 고친다 (SPEC F13).
 *
 * 트랜잭션마다 모든 참조를 보고 틀린 조사를 고치는 트랜잭션을 덧붙인다. 덧붙인 것은 실행 취소 기록에서
 * 원래 트랜잭션과 한 묶음이 되므로, 번호가 바뀌어 고친 조사는 실행 취소 한 번에 함께 돌아온다.
 * 쓰는 중인 조사는 고치지 않는다. 커서나 선택이 걸친 낱말은 그 참조의 글자가 이번에 바뀌었을 때만 고친다.
 * 한글을 조합하는 중에는 아무것도 고치지 않고, 조합이 끝나면 다시 본다.
 */
export const JosaAdjust = Extension.create({
  name: 'josaAdjust',

  addProseMirrorPlugins() {
    let view: EditorView | null = null
    return [
      new Plugin({
        key: josaKey,
        view: (editorView) => {
          view = editorView
          const check = () =>
            setTimeout(() => {
              if (editorView.isDestroyed || editorView.composing) return
              if (findFixesAfter([], editorView.state, editorView.state).length === 0) return
              // 덧붙이는 트랜잭션으로 고쳐야 조합한 글과 같은 실행 취소 묶음이 된다.
              editorView.dispatch(editorView.state.tr.setMeta(josaKey, true))
            })
          editorView.dom.addEventListener('compositionend', check)
          return {
            destroy: () => {
              editorView.dom.removeEventListener('compositionend', check)
              view = null
            },
          }
        },
        appendTransaction: (transactions, oldState, newState) => {
          if (view?.composing || transactions.some((tr) => tr.getMeta('composition'))) return null
          const isChecked = transactions.some((tr) => tr.getMeta(josaKey))
          const isChanged =
            // 참고문헌만 바뀌면 문서는 달라져도 글은 그대로다.
            oldState.doc.content !== newState.doc.content ||
            getNumbering(oldState) !== getNumbering(newState) ||
            !oldState.selection.eq(newState.selection)
          if (!isChecked && !isChanged) return null

          const fixes = findFixesAfter(transactions, oldState, newState)
          if (fixes.length === 0) return null
          const { tr } = newState
          applyFixes(tr, fixes)
          if (transactions.every((transaction) => transaction.getMeta('addToHistory') === false)) {
            tr.setMeta('addToHistory', false)
          }
          return tr
        },
      }),
    ]
  },
})

/**
 * 편집기를 거치지 않은 문서의 틀린 조사를 모두 고친다. 파일에서 읽은 문서에 쓴다.
 * 고친 것이 없으면 받은 문서를 그대로 돌려준다.
 */
export function adjustJosa(
  doc: ProseMirrorNode,
  settings: Readonly<NumberingSettings>,
): ProseMirrorNode {
  const fixes = findFixes(doc, numberDocumentOutside(doc, settings), settings, () => true)
  if (fixes.length === 0) return doc
  const transform = new Transform(doc)
  applyFixes(transform, fixes)
  return transform.doc
}

/** `transactions`를 적용한 뒤에 고칠 조사. 쓰는 중인 낱말은 뺀다. */
function findFixesAfter(
  transactions: readonly Transaction[],
  oldState: EditorState,
  newState: EditorState,
): JosaFix[] {
  // 설정은 실행 취소로 되돌아가지 않으므로, 되돌아온 조사가 지금의 설정과 다를 수 있다.
  const isHistory = transactions.some(isHistoryTransaction)
  const isAround = transactions.some((tr) => tr.getMeta(aroundKey))
  const oldNumbering = getNumbering(oldState)
  const oldSettings = getNumberingSettings(oldState)
  const numbering = getNumbering(newState)
  const settings = getNumberingSettings(newState)
  const { from, to } = newState.selection
  const isRenumbered = (targetIds: readonly string[]) =>
    resolveReference(oldNumbering, targetIds, oldSettings).text !==
    resolveReference(numbering, targetIds, settings).text
  return findFixes(
    newState.doc,
    numbering,
    settings,
    (word) => isHistory || isAround || from > word.to || to < word.from || isRenumbered(word.targetIds),
  )
}

function findFixes(
  doc: ProseMirrorNode,
  numbering: Numbering,
  settings: Readonly<ReferenceSettings>,
  canFix: (word: FollowingWord) => boolean,
): JosaFix[] {
  const fixes: JosaFix[] = []
  doc.descendants((block, blockPos) => {
    if (!block.isTextblock) return true
    block.forEach((node, offset, index) => {
      if (node.type.name !== 'reference') return
      const { targetIds } = node.attrs
      // 묶음·범위 참조는 마지막 번호나 기호로 읽는다.
      const { status, text } = resolveReference(numbering, targetIds, settings)
      if (status === 'broken') return
      const sound = readFinalSound(text)
      if (sound === null) return

      const from = blockPos + 1 + offset + node.nodeSize
      const chars = readWord(block, index + 1)
      const edit = fixJosa(chars.map(({ char }) => char).join(''), sound)
      if (!edit) return
      if (!canFix({ targetIds, from, to: from + chars.length })) return
      fixes.push({
        from: from + edit.from,
        to: from + edit.to,
        text: edit.text,
        // 넣기만 할 때도 바로 뒤의 글자가 있다. 그 글자의 모양을 따른다.
        marks: chars[edit.from]!.marks,
      })
    })
    return false
  })
  return fixes
}

/** 글 덩어리의 `index`번째 자식부터 띄어쓰기 앞까지 이어지는 글자와 그 글자 모양 */
function readWord(
  block: ProseMirrorNode,
  index: number,
): { char: string; marks: readonly Mark[] }[] {
  const chars: { char: string; marks: readonly Mark[] }[] = []
  for (let i = index; i < block.childCount; i++) {
    const node = block.child(i)
    if (!node.isText) break
    // 위치를 세는 단위와 같게 UTF-16 글자 하나씩 본다. 조사는 모두 한 단위짜리 글자다.
    for (const char of node.text!.split('')) {
      if (/\s/.test(char)) return chars
      chars.push({ char, marks: node.marks })
    }
  }
  return chars
}

/** 뒤에서부터 고쳐서 앞의 위치가 바뀌지 않게 한다. */
function applyFixes(transform: Transform, fixes: readonly JosaFix[]) {
  const { schema } = transform.doc.type
  for (const { from, to, text, marks } of [...fixes].reverse()) {
    if (text) transform.replaceWith(from, to, schema.text(text, marks))
    else transform.delete(from, to)
  }
}
