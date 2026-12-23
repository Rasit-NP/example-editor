import { Extension } from '@tiptap/core'
import type { Mark, Node as ProseMirrorNode, Schema } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import type { CitableSources } from '../bibliography/citation'
import { appendBibliography, toHangulText } from '../export/hangulText'
import type { Numbering, ReferenceSettings } from '../numbering/numbering'
import { upgradeReferences } from '../storage/documentFormat'
import { getCitableSources } from './citationDisplay'
import { afterComposition } from './composition'
import { dispatchAlone, startAction } from './exampleCommands'
import { getNumbering, getNumberingSettings } from './exampleNumbering'
import { insertContent, pasteContent } from './pasteContent'
import { readSelectedContent, removeSelectedContent, setCursorAt } from './selectedContent'

/** 이 편집기에서 복사한 내용을 담는 `<meta>`의 이름. 다른 곳에서 복사한 글에는 없다. */
const CONTENT_NAME = 'example-editor'
/** `readSelectedContent`가 나누어 담는 노드 */
const CONTENT_NODES = ['paragraph', 'example', 'exampleText', 'subExample']
/** 줄을 나누는 글자. 워드 프로세서는 문단 안의 줄바꿈을 `\v`로 쓰기도 한다. */
const LINE_BREAK = /\r\n|[\n\r\v\f\u2028\u2029]/

/**
 * 복사, 잘라내기, 붙여넣기와 브라우저의 끌어 놓기를 처리한다.
 * 편집기의 기본 동작은 번호와 글을 구분하지 않아서 예문이 흐트러지므로 쓰지 않는다.
 */
export const Clipboard = Extension.create({
  name: 'clipboard',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('clipboard'),
        props: {
          handleDOMEvents: {
            copy: handleCopy,
            cut: handleCopy,
            paste: handlePaste,
            drop: handleDrop,
          },
        },
      }),
    ]
  },
})

function handleCopy(view: EditorView, event: ClipboardEvent): boolean {
  const { state } = view
  const data = event.clipboardData
  if (state.selection.empty || !data) return false
  event.preventDefault()

  const content = readSelectedContent(state.doc, state.selection)
  if (!content) return true

  writeClipboard(
    data,
    content.nodes,
    getNumbering(state),
    getNumberingSettings(state),
    getCitableSources(state),
  )

  if (event.type === 'cut' && view.editable) {
    const tr = startAction(state)
    setCursorAt(tr, removeSelectedContent(tr, content))
    dispatchAlone(view, tr.setMeta('uiEvent', 'cut').scrollIntoView())
  }
  return true
}

function handlePaste(view: EditorView, event: ClipboardEvent): boolean {
  const data = event.clipboardData
  if (!data || !view.editable) return false
  event.preventDefault()

  const { schema } = view.state
  const copied = readContent(data, schema)
  const text = data.getData('text/plain')
  const paste = () => {
    const { storedMarks, selection } = view.state
    const nodes = copied ?? readText(text, schema, storedMarks ?? selection.$from.marks())
    if (nodes.length === 0) return
    dispatchAlone(view, pasteContent(view.state, nodes).setMeta('uiEvent', 'paste'))
  }

  if (view.composing) {
    // 조합 중이던 글자를 문서에 확정한 다음에 넣는다.
    afterComposition(view, () => {
      view.focus()
      paste()
    })
    view.dom.blur()
  } else {
    paste()
  }
  return true
}

/**
 * 선택한 글이나 편집기 밖의 글을 끌어서 놓는다. 붙여넣기와 같은 규칙으로 놓은 자리에 넣는다.
 * 번호와 기호를 끄는 것은 브라우저의 끌어 놓기가 아니라서 여기로 오지 않는다.
 */
function handleDrop(view: EditorView, event: DragEvent): boolean {
  const data = event.dataTransfer
  if (!data || !view.editable) return false
  // 막지 않으면 놓은 파일을 열거나 놓은 글을 화면에 바로 넣는다.
  event.preventDefault()

  const { state, dragging } = view
  view.dragging = null
  const target = view.posAtCoords({ left: event.clientX, top: event.clientY })
  if (!target) return true

  const tr = startAction(state)
  const place = { pos: target.pos, isGap: false }
  const { from, to } = state.selection
  const content = dragging && readSelectedContent(state.doc, state.selection)
  if (content) {
    // Ctrl을 누르면 복제한다.
    if (!event.ctrlKey) {
      if (target.pos >= from && target.pos <= to) return true
      removeSelectedContent(tr, content)
      place.pos = tr.mapping.map(target.pos)
    }
    insertContent(tr, place, content.nodes)
  } else {
    const { doc, schema } = state
    const marks = doc.resolve(target.pos).marks()
    const nodes = readContent(data, schema) ?? readText(data.getData('text/plain'), schema, marks)
    insertContent(tr, place, nodes)
  }
  view.focus()
  dispatchAlone(view, tr.setMeta('uiEvent', 'drop'))
  return true
}

/**
 * 한글에 붙일 글을 일반 텍스트와 HTML로 담는다. 번호, 기호, 참조는 `numbering`과 `settings`의
 * 글자로, 인용은 `citable`의 글자로 들어간다.
 * `hasBibliography`면 글의 끝에 참고문헌 목록을 더한다.
 * 이 편집기에 붙이면 글자가 아니라 원래 내용을 되살린다. 참고문헌 목록은 되살리지 않는다.
 */
export function writeClipboard(
  data: DataTransfer,
  nodes: readonly ProseMirrorNode[],
  numbering: Numbering,
  settings: Readonly<ReferenceSettings>,
  citable: CitableSources,
  hasBibliography = false,
) {
  const content = toHangulText(nodes, numbering, settings, citable)
  const { text, html } = hasBibliography ? appendBibliography(content, citable) : content
  data.clearData()
  data.setData('text/html', writeContent(nodes) + html)
  data.setData('text/plain', text)
}

/** 붙여 넣을 때 그대로 되살릴 수 있게, 화면에 보이지 않는 요소에 내용을 담는다. */
function writeContent(nodes: readonly ProseMirrorNode[]): string {
  const meta = document.createElement('meta')
  meta.name = CONTENT_NAME
  meta.content = JSON.stringify(nodes)
  return meta.outerHTML
}

/** 이 편집기에서 복사한 내용을 읽는다. 아니거나 읽을 수 없으면 null이다. */
function readContent(data: DataTransfer, schema: Schema): ProseMirrorNode[] | null {
  const html = data.getData('text/html')
  if (!html.includes(CONTENT_NAME)) return null
  const meta = new DOMParser()
    .parseFromString(html, 'text/html')
    .querySelector<HTMLMetaElement>(`meta[name="${CONTENT_NAME}"]`)
  if (!meta) return null
  try {
    // 이 버전이 나오기 전에 열어 둔 탭에서 복사한 것일 수 있다.
    const nodes = (JSON.parse(meta.content) as unknown[]).map((json) =>
      schema.nodeFromJSON(upgradeReferences(json)),
    )
    for (const node of nodes) node.check()
    return nodes.every(({ type }) => CONTENT_NODES.includes(type.name)) ? nodes : null
  } catch {
    return null
  }
}

/** 편집기 밖에서 온 글을 한 줄씩 나눈다. 여러 줄이면 빈 줄은 뺀다. */
function readText(text: string, schema: Schema, marks: readonly Mark[]): ProseMirrorNode[] {
  const lines = text.split(LINE_BREAK)
  return lines
    .filter((line) => (lines.length > 1 ? line.trim() !== '' : line !== ''))
    .map((line) => schema.node('exampleText', null, schema.text(line, marks)))
}
