import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import type { EditorState } from '@tiptap/pm/state'
import { resolveReference, type Numbering } from '../numbering/numbering'
import { isExample } from './exampleCommands'
import { getNumbering } from './exampleNumbering'

/** 참조 목록의 한 줄. 예문이나 하위 예문 하나다. */
export interface ReferenceTarget {
  id: string
  kind: 'example' | 'subExample'
  /** 예문이나 하위 예문 자리에 보이는 번호나 기호 */
  displayText: string
  /** 고르면 참조로 보일 글자 */
  referenceText: string
  text: string
  /** 검색어와 비교할 번호. 예: `87`, `87가` */
  number: string
}

export interface FilteredTargets {
  targets: readonly ReferenceTarget[]
  /** 번호가 검색어와 정확히 같은 항목 */
  exact: ReferenceTarget | undefined
}

/** 참조할 수 있는 모든 예문과 하위 예문을 문서 순서대로 늘어놓는다. */
export function listTargets(state: EditorState): ReferenceTarget[] {
  const numbering = getNumbering(state)
  const targets: ReferenceTarget[] = []

  const add = (id: string, textblock: ProseMirrorNode) => {
    const entry = numbering.get(id)
    if (!entry) return
    const { kind, displayText, referenceText } = entry
    const number = `${entry.number}${entry.kind === 'subExample' ? entry.label : ''}`
    const text = readText(textblock, numbering)
    targets.push({ id, kind, displayText, referenceText, text, number })
  }

  state.doc.forEach((example) => {
    if (!isExample(example)) return
    // 첫 번째는 예문의 글이고, 나머지는 모두 하위 예문이다.
    example.forEach((part, _offset, index) => add((index === 0 ? example : part).attrs.id, part))
  })
  return targets
}

/** `pos`가 있는 블록보다 앞에 있는 가장 가까운 예문의 id */
export function findExampleBefore(doc: ProseMirrorNode, pos: number): string | undefined {
  const blocksBefore = doc.children.slice(0, doc.resolve(pos).index(0))
  return blocksBefore.reverse().find(isExample)?.attrs.id
}

/** 번호가 검색어로 시작하거나 글에 검색어가 들어 있는 항목만 남긴다. */
export function filterTargets(
  targets: readonly ReferenceTarget[],
  query: string,
): FilteredTargets {
  const text = normalize(query)
  // `(1-가)`처럼 화면에 보이는 대로 입력해도 찾게 괄호와 기호는 뺀다.
  const number = text.replace(/[\p{P}\p{S}\s]/gu, '')
  if (text === '') return { targets, exact: undefined }

  return {
    targets: targets.filter(
      (target) =>
        (number !== '' && target.number.startsWith(number)) || normalize(target.text).includes(text),
    ),
    exact: targets.find((target) => target.number === number),
  }
}

function normalize(text: string): string {
  return text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()
}

/** 글에 든 참조는 현재 번호로, 줄바꿈은 빈칸으로 바꿔 한 줄로 읽는다. */
function readText(textblock: ProseMirrorNode, numbering: Numbering): string {
  return textblock.textBetween(0, textblock.content.size, '', (leaf) =>
    leaf.type.name === 'reference'
      ? resolveReference(numbering, leaf.attrs.targetId).text
      : ' ',
  )
}
