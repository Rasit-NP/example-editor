import type { Editor } from '@tiptap/core'
import { redoNoScroll, undoNoScroll } from '@tiptap/pm/history'
import { formatListedSource, isListedUncited } from '../bibliography/citation'
import { sortSources } from '../bibliography/order'
import { filterSources } from '../bibliography/search'
import { getTemplate } from '../bibliography/settings'
import type { Source, SourceType } from '../bibliography/source'
import {
  getDocumentKey,
  getSources,
  isBibliographyOnly,
  markListed,
  putSource,
  removeSource,
} from './bibliography'
import { findCitationsOf, getCitableSources, getCitedIds } from './citationDisplay'
import { insertCitation } from './citationPicker'
import { finishComposition, isDuringComposition } from './composition'
import { openConfirmDialog } from './confirmDialog'
import { explainRemoval } from './deleteWarning'
import { createButton, createIconButton, createTextInput, withFieldIcon } from './elements'
import { blockNativeUndo, isUndoOrRedo } from './nativeUndo'
import { createSourceForm, renderRuns, type SourceForm } from './sourceForm'

export interface BibliographyPanel {
  isShown: () => boolean
  /** 열거나 닫는다. 쓰던 문헌이 있으면 닫기 전에 묻는다. */
  toggle: () => Promise<void>
  /** 열리거나 닫힐 때마다 알린다. */
  onToggle: (listener: (isShown: boolean) => void) => void
  /** 다른 파일을 열기 전에, 쓰던 문헌을 버려도 되는지 묻는다. 쓰던 것이 없으면 묻지 않고 true다. */
  confirmOpen: () => Promise<boolean>
}

const EMPTY_HINT = '아직 넣은 문헌이 없습니다. [추가]를 눌러 넣어 주세요.'
const NO_MATCH_HINT = '맞는 문헌이 없습니다.'
const LIST_HINT = '문헌을 누르면 고치거나 지울 수 있습니다. [인용]을 누르면 본문에 넣습니다.'
const UNLISTED_HINT =
  '흐린 문헌은 인용하지 않아서 [전체 복사]의 참고문헌 목록에 들어가지 않습니다. 각주에서만 인용한 문헌은 [목록에 넣기]를 켜 주세요.'
const REMOVED_NOTICE = '문헌을 지웠습니다. Ctrl+Z를 누르면 되돌아옵니다.'

/**
 * 문서의 참고문헌을 보고 넣고 고치고 지우는 패널을 주어진 요소 안에 만든다 (SPEC F17).
 * 문헌은 편집기의 문서에 있고, 패널은 문서가 바뀔 때마다 목록을 다시 보여 준다.
 */
export function createBibliographyPanel(
  element: HTMLElement,
  editor: Editor,
  isInitiallyShown = false,
): BibliographyPanel {
  let isShown = isInitiallyShown
  let documentKey = getDocumentKey(editor.state)
  let sources = getSources(editor.state)
  let citable = getCitableSources(editor.state)
  /** 지금 채우고 있는 칸. 없으면 목록을 보여 준다. */
  let form: SourceForm | null = null
  /** 고치고 있는 문헌의 id. 새로 넣는 중이면 null이다. */
  let editingId: string | null = null
  /** 같은 종류를 이어서 넣기 쉽게, 마지막에 넣은 종류를 처음에 골라 둔다. */
  let lastType: SourceType = 'book'
  /** 칸을 채우는 화면을 여는 동안 기억해 둘 목록의 스크롤 위치 */
  let listScroll = 0
  const toggleListeners = new Set<(isShown: boolean) => void>()
  const windowListeners = new AbortController()

  const title = document.createElement('h2')
  const addButton = createButton('추가', undefined, 'add')
  addButton.title = '문헌을 새로 넣기'
  addButton.className = 'primary'
  const closeButton = createIconButton('닫기', 'dismiss')
  closeButton.title = '참고문헌 닫기'
  const header = document.createElement('header')
  header.append(title, addButton, closeButton)

  const search = createTextInput('저자, 연도, 제목으로 찾기')
  search.setAttribute('aria-label', '참고문헌 찾기')
  const list = document.createElement('ul')
  list.setAttribute('aria-label', '참고문헌 목록')
  const hint = document.createElement('p')
  hint.setAttribute('role', 'status')
  const listView = document.createElement('div')
  listView.className = 'bibliography-list'
  listView.append(withFieldIcon(search), list, hint)
  element.append(header, listView)

  const items = () => [...list.querySelectorAll<HTMLButtonElement>('button[data-id]')]
  const findItem = (id: string) => items().find(({ dataset }) => dataset.id === id)
  const findMark = (id: string) =>
    [...list.querySelectorAll<HTMLInputElement>('input[data-id]')].find(
      ({ dataset }) => dataset.id === id,
    )

  const renderList = (notice?: string) => {
    const { scrollTop } = list
    const { activeElement } = document
    const focusedId = activeElement?.closest<HTMLElement>('[data-id]')?.dataset.id
    const isMarkFocused = list.contains(activeElement) && activeElement instanceof HTMLInputElement
    const visible = filterSources(sortSources(sources), search.value, citable.yearLabels)
    const citedIds = getCitedIds(editor.state)
    list.replaceChildren(...visible.map((source) => createItem(source, citedIds.has(source.id))))
    list.hidden = visible.length === 0
    list.scrollTop = scrollTop
    if (focusedId) {
      const mark = isMarkFocused ? findMark(focusedId) : undefined
      ;(mark ?? findItem(focusedId) ?? addButton).focus({ preventScroll: true })
    }
    const hasUnlisted = list.querySelector('.unlisted') !== null
    const status =
      sources.length === 0
        ? EMPTY_HINT
        : visible.length === 0
          ? NO_MATCH_HINT
          : hasUnlisted
            ? `${LIST_HINT}\n${UNLISTED_HINT}`
            : LIST_HINT
    hint.textContent = notice ?? status
  }

  const createItem = (source: Source, isCited: boolean): HTMLElement => {
    const item = document.createElement('li')
    const button = createTitledButton('', '고치거나 지우기')
    button.dataset.id = source.id
    button.append(...renderRuns(formatListedSource(citable, source)))
    button.addEventListener('click', () => {
      openForm(source)
      form?.focus()
    })
    const cite = createTitledButton('인용', '본문의 커서 자리에 인용 넣기')
    cite.addEventListener('click', () => {
      void finishComposition(editor.view).then(() => insertCitation(editor.view, source.id))
    })
    const side = document.createElement('div')
    side.append(cite)
    item.append(button, side)
    // 인용한 문헌과 사전·말뭉치·웹 자료는 늘 목록에 들어가므로 고를 것이 없다.
    if (!isCited && source.type !== 'database') {
      item.classList.toggle('unlisted', !isListedUncited(source))
      item.append(createMark(source))
    }
    return item
  }

  /** 인용하지 않은 문헌을 참고문헌 목록에 넣을지 켜고 끄는 칸 */
  const createMark = ({ id, alwaysListed }: Source): HTMLElement => {
    const label = document.createElement('label')
    label.title = '본문에 인용하지 않아도 [전체 복사]의 참고문헌 목록에 넣기'
    const mark = document.createElement('input')
    mark.type = 'checkbox'
    mark.dataset.id = id
    mark.checked = alwaysListed === true
    mark.addEventListener('change', () => markListed(editor, id, mark.checked))
    label.append(mark, '목록에 넣기')
    return label
  }

  /** 목록과 칸을 채우는 화면 가운데 지금 볼 것만 보인다. */
  const showView = () => {
    title.textContent = !form ? '참고문헌' : editingId === null ? '문헌 추가' : '문헌 고치기'
    listView.hidden = form !== null
    addButton.hidden = form !== null
  }

  const openForm = (source: Source | null) => {
    if (!form) listScroll = list.scrollTop
    form?.dom.remove()
    editingId = source?.id ?? null
    form = createSourceForm({
      source,
      initialType: lastType,
      getTemplate: (type) => getTemplate(citable.settings, type),
      onSave: save,
      onRemove: remove,
      onCancel: () => void cancelForm(),
    })
    element.append(form.dom)
    showView()
  }

  const closeForm = () => {
    if (!form) return
    form.dom.remove()
    form = null
    editingId = null
    showView()
    renderList()
    list.scrollTop = listScroll
  }

  const save = (source: Source) => {
    const isNew = editingId === null
    const isChanged = form?.isChanged() ?? false
    closeForm()
    if (isNew) lastType = source.type
    if (isChanged) {
      // 목록에 넣기로 한 표시는 칸에 없다. 쓰는 동안 실행 취소로 바뀌었을 수 있어서 지금 것을 쓴다.
      const alwaysListed = sources.find(({ id }) => id === source.id)?.alwaysListed
      putSource(editor, alwaysListed ? { ...source, alwaysListed } : source)
    }
    // 찾기로 좁혀 둔 목록에 없으면 어디에 들어갔는지 볼 수 없다.
    if (!findItem(source.id)) {
      search.value = ''
      renderList()
    }
    const item = findItem(source.id)
    item?.scrollIntoView({ block: 'nearest' })
    if (isNew) {
      item?.classList.add('added')
      addButton.focus()
    } else item?.focus()
  }

  /** 인용 중인 문헌이면 먼저 묻는다. 지우지 않으면 쓰던 칸으로 돌아간다. */
  const remove = () => {
    const id = editingId
    if (id === null) return
    const citations = findCitationsOf(editor.state, id)
    if (citations.length === 0) {
      removeNow(id)
      return
    }
    openConfirmDialog({
      label: '문헌 지우기',
      message: `지우려는 문헌을 인용한 곳이 ${citations.length}군데 있습니다. ${explainRemoval('인용', citations)}`,
      confirmLabel: '지우기',
      onClose: (confirmed) => {
        if (confirmed) removeNow(id)
        else form?.focus()
      },
    })
  }

  const removeNow = (id: string) => {
    const index = items().findIndex(({ dataset }) => dataset.id === id)
    closeForm()
    removeSource(editor, id)
    renderList(REMOVED_NOTICE)
    // 입력 칸이 아닌 곳에 초점을 두어 바로 Ctrl+Z로 되돌릴 수 있게 한다.
    const rest = items()
    ;(rest[Math.max(index, 0)] ?? rest.at(-1) ?? addButton).focus()
  }

  /** 쓰던 문헌을 버려도 되는지 묻는다. 버리지 않으면 쓰던 칸으로 돌아간다. */
  const confirmDiscard = (action: string): Promise<boolean> => {
    if (!form?.isChanged()) return Promise.resolve(true)
    return new Promise((resolve) => {
      openConfirmDialog({
        label: '쓰던 문헌',
        message: `쓰던 문헌이 아직 목록에 들어가지 않았습니다. ${action} 쓰던 것은 사라집니다.`,
        confirmLabel: '버리기',
        onClose: (confirmed) => {
          if (!confirmed) form?.focus()
          resolve(confirmed)
        },
      })
    })
  }

  const cancelForm = async () => {
    const id = editingId
    if (!(await confirmDiscard('그만두면'))) return
    closeForm()
    ;((id !== null && findItem(id)) || addButton).focus()
  }

  const setShown = (next: boolean) => {
    isShown = next
    element.hidden = !next
    for (const listener of toggleListeners) listener(next)
  }

  const toggle = async () => {
    if (isShown) {
      if (!(await confirmDiscard('닫으면'))) return
      closeForm()
      setShown(false)
      editor.view.focus()
    } else {
      setShown(true)
      ;(sources.length > 0 ? search : addButton).focus()
    }
  }

  /** 문서의 문헌, 인용한 문헌, 설정이 바뀌었으면 목록을 다시 보여 준다. */
  const update = () => {
    const nextKey = getDocumentKey(editor.state)
    const nextSources = getSources(editor.state)
    const nextCitable = getCitableSources(editor.state)
    const isReplaced = nextKey !== documentKey
    const isEdited = nextSources !== sources
    if (!isReplaced && !isEdited && nextCitable === citable) return
    documentKey = nextKey
    sources = nextSources
    citable = nextCitable
    if (isReplaced) {
      search.value = ''
      closeForm()
    } else if (isEdited && editingId !== null && form && !form.isChanged()) {
      // 칸을 열어 둔 채 본문에서 실행 취소했다. 고친 것이 없으면 되돌아온 내용을 보여 준다.
      const source = sources.find(({ id }) => id === editingId)
      if (source) openForm(source)
      else closeForm()
    }
    form?.refreshPreview()
    renderList()
  }

  addButton.addEventListener('click', () => {
    openForm(null)
    form?.focus()
  })
  closeButton.addEventListener('click', () => void toggle())
  search.addEventListener('input', () => renderList())

  element.addEventListener('keydown', (event) => {
    if (isUndoOrRedo(event)) {
      event.preventDefault()
      // 칸 안에서 누른 것은 본문에 영향을 주지 않는다.
      if (form || event.target === search) return
      const command = event.code === 'KeyZ' && !event.shiftKey ? undoNoScroll : redoNoScroll
      const { view } = editor
      command(view.state, (tr) => {
        view.dispatch(isBibliographyOnly(tr) ? tr : tr.scrollIntoView())
      })
      return
    }
    // 한글을 조합하는 중의 키는 입력기의 것이다.
    if (isDuringComposition(event)) return
    // 화면을 바꾼 Enter를 계속 누르고 있어도 새 화면의 버튼이 눌리지 않게 한다.
    if (event.repeat && event.key === 'Enter') event.preventDefault()
    else if (event.key === 'Escape' && form) {
      event.preventDefault()
      void cancelForm()
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && !form) moveFocus(event)
  })
  blockNativeUndo(element)

  /** 찾기 칸과 목록의 문헌 사이를 ↑, ↓로 옮겨 다닌다. */
  const moveFocus = (event: KeyboardEvent) => {
    const all = items()
    const index = all.findIndex((item) => item === event.target)
    if (index < 0 && event.target !== search) return
    const next = index + (event.key === 'ArrowDown' ? 1 : -1)
    if (next >= all.length) return
    event.preventDefault()
    ;(all[next] ?? search).focus()
  }

  window.addEventListener(
    'beforeunload',
    (event) => {
      if (form?.isChanged()) event.preventDefault()
    },
    { signal: windowListeners.signal },
  )
  editor.on('transaction', update)
  editor.on('destroy', () => windowListeners.abort())
  element.hidden = !isShown
  showView()
  renderList()

  return {
    isShown: () => isShown,
    toggle,
    onToggle: (listener) => toggleListeners.add(listener),
    confirmOpen: () => confirmDiscard('다른 파일을 열면'),
  }
}

/** 누르는 동작은 만든 다음에 붙인다. */
function createTitledButton(label: string, title: string): HTMLButtonElement {
  const button = createButton(label)
  button.title = title
  return button
}
