import { Extension, type Editor } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import {
  computeNumbering,
  DEFAULT_NUMBERING_SETTINGS,
  resolveReference,
  type ExampleSummary,
  type Numbering,
  type NumberingSettings,
} from '../numbering/numbering'
import { isSameSettings } from '../numbering/settings'

interface NumberingOptions {
  /** 처음에 쓸 표기 설정 */
  settings: Readonly<NumberingSettings>
}

interface NumberingState {
  settings: Readonly<NumberingSettings>
  numbering: Numbering
  /** 예문, 하위 예문, 참조에 표시할 글자를 화면에 전하는 decoration */
  decorations: DecorationSet
  /** 문서 순서대로 늘어놓은 오류 참조의 위치 */
  brokenReferences: readonly number[]
}

const numberingKey = new PluginKey<NumberingState>('exampleNumbering')

/** 글이나 표기 설정이 바뀔 때마다 번호와 기호를 다시 계산해 플러그인 상태에 둔다. */
export const ExampleNumbering = Extension.create<NumberingOptions>({
  name: 'exampleNumbering',

  addOptions: () => ({ settings: DEFAULT_NUMBERING_SETTINGS }),

  addProseMirrorPlugins() {
    const { settings: initialSettings } = this.options
    return [
      new Plugin<NumberingState>({
        key: numberingKey,
        state: {
          init: (_config, state) => numberDocument(state.doc, initialSettings),
          apply: (tr, previous, oldState) => {
            const settings: Readonly<NumberingSettings> | undefined = tr.getMeta(numberingKey)
            // 참고문헌만 바뀌면 문서는 달라져도 글은 그대로다.
            return settings || tr.doc.content !== oldState.doc.content
              ? numberDocument(tr.doc, settings ?? previous.settings)
              : previous
          },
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

/** 지금 쓰고 있는 표기 설정 */
export function getNumberingSettings(state: EditorState): Readonly<NumberingSettings> {
  return numberingKey.getState(state)?.settings ?? DEFAULT_NUMBERING_SETTINGS
}

/**
 * 표기 설정을 바꾸고 문서 전체의 번호와 참조를 다시 그린다. 이미 같은 설정이면 아무 일도 하지 않는다.
 * 실행 취소로 되돌아가지 않도록 실행 취소 기록에 남기지 않는다. 그때 맞춘 조사도 남지 않는다.
 */
export function setNumberingSettings({ view }: Editor, settings: Readonly<NumberingSettings>) {
  if (isSameSettings(settings, getNumberingSettings(view.state))) return
  view.dispatch(view.state.tr.setMeta(numberingKey, { ...settings }).setMeta('addToHistory', false))
}

/** 표기 설정이 바뀔 때마다 새 설정을 알린다. 돌려준 함수를 부르면 그만 알린다. */
export function onNumberingSettingsChange(
  editor: Editor,
  listener: (settings: Readonly<NumberingSettings>) => void,
): () => void {
  let previous = getNumberingSettings(editor.state)
  const check = () => {
    const settings = getNumberingSettings(editor.state)
    if (settings === previous) return
    previous = settings
    listener(settings)
  }
  editor.on('transaction', check)
  return () => editor.off('transaction', check)
}

/** 현재 문서에서 대상이 없는 오류 참조의 위치. 문서 순서대로 늘어놓는다. */
export function getBrokenReferences(state: EditorState): readonly number[] {
  return numberingKey.getState(state)?.brokenReferences ?? []
}

/** 예문, 하위 예문, 참조, 인용의 decoration에서 그 자리에 표시할 글자를 찾는다. */
export function getDisplayText(decorations: readonly Decoration[]): string {
  for (const { spec } of decorations) {
    if (typeof spec.displayText === 'string') return spec.displayText
  }
  return ''
}

/** 참조나 인용의 decoration을 보고 가리키는 것이 없는 오류인지 가린다. */
export function isBroken(decorations: readonly Decoration[]): boolean {
  return decorations.some(({ spec }) => spec.broken === true)
}

/** 편집기를 거치지 않은 문서의 번호와 기호를 구한다. */
export function numberDocumentOutside(
  doc: ProseMirrorNode,
  settings: Readonly<NumberingSettings>,
): Numbering {
  return computeNumbering(summarizeExamples(doc).examples, settings)
}

function summarizeExamples(doc: ProseMirrorNode) {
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
  return { examples, numbered }
}

function numberDocument(
  doc: ProseMirrorNode,
  settings: Readonly<NumberingSettings>,
): NumberingState {
  const { examples, numbered } = summarizeExamples(doc)
  const numbering = computeNumbering(examples, settings)
  const decorations = numbered.map(({ id, from, to }) =>
    Decoration.node(from, to, {}, { displayText: numbering.get(id)?.displayText }),
  )
  const brokenReferences: number[] = []
  // 뒤에 나오는 예문도 가리킬 수 있으므로 번호를 모두 매긴 다음에 참조를 본다.
  doc.descendants((node, pos) => {
    if (node.type.name !== 'reference') return
    const { status, text } = resolveReference(numbering, node.attrs.targetIds, settings)
    const spec = { displayText: text, broken: status === 'broken' }
    if (spec.broken) brokenReferences.push(pos)
    decorations.push(Decoration.node(pos, pos + node.nodeSize, {}, spec))
  })
  return {
    settings,
    numbering,
    decorations: DecorationSet.create(doc, decorations),
    brokenReferences,
  }
}
