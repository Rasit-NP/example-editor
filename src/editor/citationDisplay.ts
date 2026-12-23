import { Extension } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import {
  resolveCitation,
  toCitableSources,
  type CitableSources,
  type ResolvedCitation,
} from '../bibliography/citation'
import type { Source } from '../bibliography/source'
import { readSources } from './bibliography'
import type { CitationAttrs } from './citation'

interface CitationState {
  sources: readonly Source[]
  /** 하나 이상의 인용이 가리키는 문헌의 id. 지워진 문헌은 뺀다. */
  citedIds: ReadonlySet<string>
  citable: CitableSources
  /** 인용에 표시할 글자를 화면에 전하는 decoration */
  decorations: DecorationSet
  /** 문서 순서대로 늘어놓은, 가리키는 문헌이 모두 지워진 인용의 위치 */
  brokenCitations: readonly number[]
}

const citationKey = new PluginKey<CitationState>('citationDisplay')

/** 글이나 문헌이 바뀔 때마다 인용의 글자를 다시 만들어 플러그인 상태에 둔다. */
export const CitationDisplay = Extension.create({
  name: 'citationDisplay',

  addProseMirrorPlugins() {
    return [
      new Plugin<CitationState>({
        key: citationKey,
        state: {
          init: (_config, state) => resolveDocument(state.doc),
          apply: (tr, previous) => (tr.docChanged ? resolveDocument(tr.doc, previous) : previous),
        },
        props: {
          decorations: (state) => citationKey.getState(state)?.decorations,
        },
      }),
    ]
  },
})

/**
 * 인용의 글자를 만드는 데 필요한 문서의 문헌. 문헌이 바뀌거나, 처음 인용하거나 더는 인용하지 않는 문헌이
 * 생겨서 글자가 달라질 수 있을 때만 새 객체가 된다.
 */
export function getCitableSources(state: EditorState): CitableSources {
  return citationKey.getState(state)?.citable ?? toCitableSources([], new Set())
}

/** 본문에 인용한 문헌의 id */
export function getCitedIds(state: EditorState): ReadonlySet<string> {
  return citationKey.getState(state)?.citedIds ?? new Set()
}

/** 가리키는 문헌이 모두 지워진 인용의 위치. 문서 순서대로 늘어놓는다. */
export function getBrokenCitations(state: EditorState): readonly number[] {
  return citationKey.getState(state)?.brokenCitations ?? []
}

/**
 * 인용을 넣으면 보일 글자를 미리 구한다. 이 인용 때문에 `2010a`처럼 구별하게 되는 것까지 맞춘다.
 * 고치는 중이면 그 인용의 위치를 `editedPos`로 준다.
 */
export function previewCitation(
  { doc }: EditorState,
  { cited, style }: CitationAttrs,
  editedPos?: number,
): ResolvedCitation {
  const listedIds = new Set(cited.map(({ sourceId }) => sourceId))
  forEachCitation(doc, (attrs, pos) => {
    if (pos !== editedPos) for (const { sourceId } of attrs.cited) listedIds.add(sourceId)
  })
  return resolveCitation(toCitableSources(readSources(doc), listedIds), cited, style)
}

/** 문헌을 지우면 달라지는 인용. 남는 문헌이 없어서 오류가 되는지를 인용마다 알린다. */
export function findCitationsOf(state: EditorState, id: string): { isBroken: boolean }[] {
  const { byId } = getCitableSources(state)
  const found: { isBroken: boolean }[] = []
  forEachCitation(state.doc, ({ cited }) => {
    if (!cited.some(({ sourceId }) => sourceId === id)) return
    const isKept = cited.some(({ sourceId }) => sourceId !== id && byId.has(sourceId))
    found.push({ isBroken: !isKept })
  })
  return found
}

function forEachCitation(
  doc: ProseMirrorNode,
  visit: (attrs: CitationAttrs, pos: number) => void,
) {
  doc.descendants((node, pos) => {
    if (node.type.name === 'citation') visit(node.attrs as CitationAttrs, pos)
  })
}

function resolveDocument(doc: ProseMirrorNode, previous?: CitationState): CitationState {
  const sources = readSources(doc)
  const citations: { attrs: CitationAttrs; pos: number }[] = []
  const used = new Set<string>()
  forEachCitation(doc, (attrs, pos) => {
    citations.push({ attrs, pos })
    for (const { sourceId } of attrs.cited) used.add(sourceId)
  })

  // 글을 쓸 때마다 문헌을 다시 늘어놓지 않게, 달라진 것이 없으면 전의 것을 쓴다.
  const citedIds = new Set(sources.map(({ id }) => id).filter((id) => used.has(id)))
  const isSame = previous?.sources === sources && isSameSet(previous.citedIds, citedIds)
  const citable = isSame ? previous.citable : toCitableSources(sources, citedIds)

  const brokenCitations: number[] = []
  // 앞의 인용의 글자도 뒤에 나오는 인용에 따라 달라지므로, 모두 모은 다음에 만든다.
  const decorations = citations.map(({ attrs: { cited, style }, pos }) => {
    const { status, text } = resolveCitation(citable, cited, style)
    const spec = { displayText: text, broken: status === 'broken' }
    if (spec.broken) brokenCitations.push(pos)
    return Decoration.node(pos, pos + 1, {}, spec)
  })
  return {
    sources,
    citedIds: isSame ? previous.citedIds : citedIds,
    citable,
    decorations: DecorationSet.create(doc, decorations),
    brokenCitations,
  }
}

function isSameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((item) => b.has(item))
}
