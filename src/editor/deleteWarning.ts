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
  const lost = findLost(state, tr.doc)
  if (lost.size === 0) return false
  const broken = findBrokenBy(tr.doc, lost)
  if (broken.length === 0) return false
  // 창을 띄운 편집에 딸려 온 것이다. 이미 묻고 있으므로 버린다.
  if (storage.dialog) return true

  const view = getView()
  const lostExamples = [...lost.values()].filter(({ kind }) => kind === 'example')
  // 참조하던 하위 예문만 사라지는지, 그것이 든 예문까지 사라지는지 가린다.
  const losesExample = broken.some(({ number }) =>
    lostExamples.some((example) => example.number === number),
  )
  const name = losesExample ? '예문' : '하위 예문'
  storage.dialog = openConfirmDialog({
    label: `${name} 지우기`,
    message: `지우려는 ${name}을 참조하는 곳이 ${broken.length}군데 있습니다. 지우면 그 참조는 (??)로 표시됩니다.`,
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

/** 지금 문서에는 있지만 `after`에는 없는 예문과 하위 예문을 찾는다. */
function findLost(state: EditorState, after: ProseMirrorNode): Numbering {
  const lost = new Map(getNumbering(state))
  after.descendants((node) => {
    lost.delete(node.attrs.id)
    return !node.isTextblock
  })
  return lost
}

/** 사라지는 것 때문에 새로 오류가 되는 참조마다, 그 참조가 가리키던 것을 찾는다. */
function findBrokenBy(after: ProseMirrorNode, lost: Numbering) {
  const targets: (ExampleEntry | SubExampleEntry)[] = []
  after.descendants(({ type, attrs }) => {
    const target = type.name === 'reference' ? lost.get(attrs.targetId) : undefined
    if (target) targets.push(target)
  })
  return targets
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
