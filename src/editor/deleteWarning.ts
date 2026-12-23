import { Extension } from '@tiptap/core'
import { closeHistory, isHistoryTransaction } from '@tiptap/pm/history'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import type { ExampleEntry, Numbering, SubExampleEntry } from '../numbering/numbering'
import { openConfirmDialog, type ConfirmDialog } from './confirmDialog'
import { getNumbering } from './exampleNumbering'
import { ExampleSelection } from './exampleSelection'

const warningKey = new PluginKey('deleteWarning')
/** [지우기]를 눌러서 다시 묻지 않을 트랜잭션에 붙이는 표시 */
const CONFIRMED = 'confirmed'

interface WarningStorage {
  /** 지금 떠 있는 확인 창 */
  dialog: ConfirmDialog | null
}

/**
 * 참조 중인 예문이나 하위 예문이 사라지기 전에 확인을 받는다.
 *
 * 키나 명령마다 검사하지 않고, 모든 편집이 지나는 이곳에서 적용한 뒤의 문서를 미리 보고 가린다.
 * 물어볼 편집은 적용하지 않고 들고 있다가 [지우기]를 누르면 그대로 적용한다.
 */
export const DeleteWarning = Extension.create<object, WarningStorage>({
  name: 'deleteWarning',

  addStorage: () => ({ dialog: null }),

  dispatchTransaction({ transaction, next }) {
    if (!askBefore(transaction, this.editor.state, () => this.editor.view, this.storage)) {
      next(transaction)
    }
  },

  addProseMirrorPlugins() {
    const { storage } = this
    const askBeforeComposing = (view: EditorView): boolean => {
      const tr = replaceByComposing(view.state)
      return tr !== null && askBefore(tr, view.state, () => view, storage)
    }

    return [
      new Plugin({
        key: warningKey,
        props: {
          handleKeyDown: (view, event) => isComposingKey(event) && askBeforeComposing(view),
          handleDOMEvents: {
            // 키를 거치지 않고 조합이 시작되는 경우다. 확인 창이 뜨면 편집기는 조합을 처리하지 않는다.
            compositionstart: (view) => storage.dialog !== null || askBeforeComposing(view),
            compositionupdate: () => storage.dialog !== null,
          },
        },
        view: () => ({
          update: (view, previous) => {
            // 들고 있던 편집은 바뀐 문서에 맞지 않으므로 버린다.
            if (previous.doc !== view.state.doc) storage.dialog?.cancel()
          },
          destroy: () => storage.dialog?.cancel(),
        }),
      }),
    ]
  },
})

/** 확인을 받아야 하는 편집이면 창을 띄우고 true를 돌려준다. 이때 편집은 아직 적용하지 않는다. */
function askBefore(
  tr: Transaction,
  state: EditorState,
  getView: () => EditorView,
  storage: WarningStorage,
): boolean {
  if (!tr.docChanged || isAllowed(tr)) return false
  const { lost, remaining } = findLost(state, tr.doc)
  if (lost.size === 0) return false
  const affected = findAffected(tr.doc, lost, remaining)
  if (affected.length === 0) return false
  // 창을 띄운 편집에 딸려 온 것이다. 이미 묻고 있으므로 버린다.
  if (storage.dialog) return true

  const view = getView()
  const lostExamples = [...lost.values()].filter(({ kind }) => kind === 'example')
  // 참조하던 하위 예문만 사라지는지, 그것이 든 예문까지 사라지는지 가린다.
  const losesExample = affected.some(({ targets }) =>
    targets.some(({ number }) => lostExamples.some((example) => example.number === number)),
  )
  const name = losesExample ? '예문' : '하위 예문'
  storage.dialog = openConfirmDialog({
    label: `${name} 지우기`,
    message: `지우려는 ${name}을 참조하는 곳이 ${affected.length}군데 있습니다. ${explainRemoval('참조', affected)}`,
    confirmLabel: '지우기',
    onClose: (confirmed) => {
      storage.dialog = null
      if (view.isDestroyed) return
      view.focus()
      if (confirmed && view.state.doc === tr.before) {
        // 앞뒤의 입력과 따로 실행 취소되게 한다.
        view.dispatch(closeHistory(tr).setMeta(warningKey, CONFIRMED))
        view.dispatch(closeHistory(view.state.tr))
      }
    },
  })
  return true
}

/** 예문이 사라져도 묻지 않는 편집인지 본다. */
function isAllowed(tr: Transaction): boolean {
  return (
    tr.getMeta(warningKey) === CONFIRMED ||
    tr.getMeta('uiEvent') === 'cut' ||
    isHistoryTransaction(tr) ||
    // `setContent`와 `clearContent`로 문서를 통째로 바꿀 때만 값이 있다.
    tr.getMeta('preventUpdate') !== undefined
  )
}

/** 지금 문서에는 있지만 `after`에는 없는 예문과 하위 예문, 그리고 `after`에 남는 것의 id를 찾는다. */
function findLost(state: EditorState, after: ProseMirrorNode) {
  const lost = new Map(getNumbering(state))
  const remaining = new Set<string>()
  after.descendants((node) => {
    if (node.attrs.id) remaining.add(node.attrs.id)
    lost.delete(node.attrs.id)
    return !node.isTextblock
  })
  return { lost: lost as Numbering, remaining: remaining as ReadonlySet<string> }
}

/** 사라지는 것을 가리키는 참조 하나 */
interface AffectedReference {
  /** 이 참조가 가리키다가 사라지는 것 */
  targets: (ExampleEntry | SubExampleEntry)[]
  /** 가리키는 것이 하나도 남지 않아서 오류 참조가 되는지 */
  isBroken: boolean
}

/** 사라지는 것을 가리키는 참조를 찾는다. 묶음·범위 참조는 일부만 사라져도 넣는다. */
function findAffected(
  after: ProseMirrorNode,
  lost: Numbering,
  remaining: ReadonlySet<string>,
): AffectedReference[] {
  const affected: AffectedReference[] = []
  after.descendants(({ type, attrs }) => {
    if (type.name !== 'reference') return
    const targetIds: readonly string[] = attrs.targetIds
    const targets = targetIds.flatMap((id) => lost.get(id) ?? [])
    if (targets.length === 0) return
    affected.push({ targets, isBroken: !targetIds.some((id) => remaining.has(id)) })
  })
  return affected
}

/** 지운 뒤에 참조나 인용이 어떻게 보이는지 알린다. `isBroken`은 가리키는 것이 하나도 남지 않는 것이다. */
export function explainRemoval(
  name: '참조' | '인용',
  affected: readonly { isBroken: boolean }[],
): string {
  const particle = name === '참조' ? '는' : '은'
  const brokenCount = affected.filter(({ isBroken }) => isBroken).length
  if (brokenCount === affected.length) return `지우면 그 ${name}${particle} (??)로 표시됩니다.`
  if (brokenCount === 0) return `지우면 그 ${name}에서 빠지고, 남은 것만 표시됩니다.`
  return `지우면 그 ${name}에서 빠지고, 가리키는 것이 모두 없어지는 ${name}${particle} (??)로 표시됩니다.`
}

/**
 * 한글 조합이 시작되면 사라질 글을 미리 지워 본다. 한 줄 안의 글만 바뀌면 null이다.
 * 여러 줄에 걸친 선택은 조합이 시작될 때 편집기가 먼저 지우고, 통째로 선택한 예문은 지우지 않는다.
 */
function replaceByComposing({ selection, tr }: EditorState): Transaction | null {
  const { $from, $to } = selection
  if (selection instanceof ExampleSelection) return null
  if ($from.sameParent($to) && $from.parent.inlineContent) return null
  return tr.deleteSelection()
}

/**
 * 입력기가 글자를 조합하기 시작하는 키인지 본다. 시작한 조합은 되돌릴 수 없으므로 이때 물어야 한다.
 * 한/영 키처럼 글자를 넣지 않는 키도 입력기를 거치므로 글자 키만 가린다.
 */
function isComposingKey({ keyCode, code, ctrlKey, altKey, metaKey }: KeyboardEvent): boolean {
  return keyCode === 229 && /^Key[A-Z]$/.test(code) && !ctrlKey && !altKey && !metaKey
}
