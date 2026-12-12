import { Extension } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { computeNumbering, type ExampleSummary, type Numbering } from '../numbering/numbering'

interface NumberingState {
  numbering: Numbering
  /** 예문과 하위 예문에 표시할 글자를 화면에 전하는 decoration */
  decorations: DecorationSet
}

const numberingKey = new PluginKey<NumberingState>('exampleNumbering')

/** 문서가 바뀔 때마다 번호와 기호를 다시 계산해 플러그인 상태에 둔다. */
export const ExampleNumbering = Extension.create({
  name: 'exampleNumbering',

  addProseMirrorPlugins() {
    return [
      new Plugin<NumberingState>({
        key: numberingKey,
        state: {
          init: (_config, state) => numberDocument(state.doc),
          apply: (tr, previous) => (tr.docChanged ? numberDocument(tr.doc) : previous),
        },
        props: {
          decorations: (state) => numberingKey.getState(state)?.decorations,
        },
      }),
    ]
  },
})

/** 현재 문서의 번호와 기호 */
export function getNumbering(state: EditorState): Numbering {
  return numberingKey.getState(state)?.numbering ?? new Map()
}

/** 예문이나 하위 예문의 decoration에서 그 자리에 표시할 글자를 찾는다. */
export function getDisplayText(decorations: readonly Decoration[]): string {
  for (const { spec } of decorations) {
    if (typeof spec.displayText === 'string') return spec.displayText
  }
  return ''
}

function numberDocument(doc: ProseMirrorNode): NumberingState {
  const examples: ExampleSummary[] = []
  const numbered: { id: string; from: number; to: number }[] = []

  doc.forEach((example, examplePos) => {
    if (example.type.name !== 'example') return

    const subExampleIds: string[] = []
    numbered.push({ id: example.attrs.id, from: examplePos, to: examplePos + example.nodeSize })
    example.forEach((child, offset) => {
      if (child.type.name !== 'subExample') return
      const from = examplePos + 1 + offset
      subExampleIds.push(child.attrs.id)
      numbered.push({ id: child.attrs.id, from, to: from + child.nodeSize })
    })
    examples.push({ id: example.attrs.id, subExampleIds })
  })

  const numbering = computeNumbering(examples)
  const decorations = numbered.map(({ id, from, to }) =>
    Decoration.node(from, to, {}, { displayText: numbering.get(id)?.displayText }),
  )
  return { numbering, decorations: DecorationSet.create(doc, decorations) }
}
