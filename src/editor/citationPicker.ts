import { Extension } from '@tiptap/core'
import type { EditorView } from '@tiptap/pm/view'
import { getSources } from './bibliography'
import type { CitationAttrs } from './citation'
import { getCitableSources, previewCitation } from './citationDisplay'
import { createCitationPopup, isCitationShortcut } from './citationPopup'
import { openNoticeDialog } from './confirmDialog'
import { runCommand } from './exampleKeymap'
import { createInlinePicker, findInsertPos, insertInline } from './inlinePicker'

const NO_SOURCE_MESSAGE =
  '인용할 문헌이 아직 없습니다. 도구 모음의 [참고문헌]을 눌러 문헌을 먼저 넣어 주세요.'

const picker = createInlinePicker({
  nodeName: 'citation',
  isShortcut: isCitationShortcut,
  canOpen: (view) => {
    if (getSources(view.state).length > 0) return true
    openNoticeDialog('인용 안내', NO_SOURCE_MESSAGE, () => view.focus())
    return false
  },
  createPopup: ({ view, place, editing, getAnchor, choose, cancel }) =>
    createCitationPopup({
      sources: getSources(view.state),
      yearLabels: getCitableSources(view.state).yearLabels,
      initial: editing ? (editing.attrs as CitationAttrs) : null,
      getAnchor,
      describe: (attrs) =>
        previewCitation(view.state, attrs, place.isEdit ? place.from : undefined).text,
      onChoose: (attrs) => choose(attrs),
      onCancel: (by) => cancel('', by),
    }),
})

/** Ctrl+Shift+K로 문헌 목록을 열고, 고른 문헌의 인용을 넣거나 이미 넣은 인용을 고친다. */
export const CitationPicker = Extension.create({
  name: 'citationPicker',

  addKeyboardShortcuts() {
    return { 'Mod-Shift-k': () => runCommand(this.editor.view, picker.open) }
  },

  addProseMirrorPlugins: () => [picker.createPlugin()],
})

/** 커서 자리에 문헌 하나를 문장 속 모양으로 인용하고 초점을 본문에 둔다. 패널의 [인용]에 쓴다. */
export function insertCitation(view: EditorView, sourceId: string) {
  view.focus()
  const pos = findInsertPos(view.state)
  const attrs: CitationAttrs = { cited: [{ sourceId, pages: '' }], style: 'narrative' }
  insertInline(view, { from: pos, to: pos }, 'citation', attrs)
}
