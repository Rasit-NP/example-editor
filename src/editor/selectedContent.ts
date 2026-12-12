import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Selection, type Transaction } from '@tiptap/pm/state'
import { isExample, isSubExample } from './exampleCommands'
import { ExampleSelection } from './exampleSelection'

interface Range {
  from: number
  to: number
}

/** 선택한 것을 옮겨 담을 수 있게 나눈 것 */
export interface SelectedContent {
  /**
   * 문서 순서대로 늘어놓은 내용. 예문과 하위 예문은 통째로 선택한 것만 그대로 담는다.
   * 일부만 선택한 것의 글은 `exampleText`에, 본문은 `paragraph`에 한 줄씩 담는다.
   */
  nodes: ProseMirrorNode[]
  /** `nodes`에 예문이나 하위 예문이 통째로 들어 있는지 */
  hasWhole: boolean
  /** 통째로 선택한 것은 번호까지, 나머지는 글만 지우는 범위 */
  ranges: Range[]
  /** 선택한 글의 처음과 끝 */
  text: Range
}

/** 내용을 넣을 자리. 글 안의 커서 자리이거나, 블록과 블록 사이의 틈이다. */
export interface Place {
  pos: number
  isGap: boolean
}

/**
 * 선택한 것을 읽는다. 선택한 글이 없으면 null이다.
 *
 * 한 예문의 글이나 한 하위 예문의 글 안에서 끌어서 선택한 것은, 전부 선택했어도 글만 선택한 것으로 본다.
 * `wholeText`가 참이면 이때도 통째로 선택한 것으로 본다.
 */
export function readSelectedContent(
  doc: ProseMirrorNode,
  selection: Selection,
  { wholeText = false } = {},
): SelectedContent | null {
  const { $from, $to, from, to, empty } = selection
  if (selection instanceof ExampleSelection) {
    const range = { from, to }
    return { nodes: [selection.node], hasWhole: true, ranges: [range], text: range }
  }
  if (empty) return null

  const isWholeText = $from.parentOffset === 0 && $to.parentOffset === $to.parent.content.size
  if ($from.parent.inlineContent && $from.sameParent($to) && !(wholeText && isWholeText)) {
    const content = $from.parent.content.cut($from.parentOffset, $to.parentOffset)
    const nodes = [textLine(doc, content)]
    return { nodes, hasWhole: false, ranges: [{ from, to }], text: { from, to } }
  }

  const blocks = findSelectedBlocks(doc, from, to)
  const firstPart = blocks[0]?.parts[0]
  const lastPart = blocks.at(-1)?.parts.at(-1)
  if (!firstPart || !lastPart) return null

  const result: SelectedContent = {
    nodes: [],
    hasWhole: false,
    ranges: [],
    text: { from: firstPart.from, to: lastPart.to },
  }
  const addWhole = (node: ProseMirrorNode, pos: number) => {
    result.nodes.push(node)
    result.ranges.push({ from: pos, to: pos + node.nodeSize })
    result.hasWhole = true
  }

  for (const { node: block, pos, parts } of blocks) {
    if (isExample(block) && coversText(block, pos, from, to)) {
      addWhole(block, pos)
      continue
    }
    for (const part of parts) {
      const isWhole = part.from === part.pos + 1 && part.to === part.pos + part.node.nodeSize - 1
      // 예문 여러 개에 걸쳐 선택했으면, 일부만 들어간 예문의 하위 예문은 다 들어갔어도 글만 담는다.
      if (isWhole && isSubExample(part.node) && blocks.length === 1) {
        addWhole(part.node, part.pos)
        continue
      }
      const content = part.node.content.cut(part.from - part.pos - 1, part.to - part.pos - 1)
      if (!isExample(block)) result.nodes.push(part.node.copy(content))
      else if (content.size > 0) result.nodes.push(textLine(doc, content))
      // 예문의 글은 예문에 늘 있어야 하므로 글만 지운다.
      const removesNode = isWhole && part.node.type.name !== 'exampleText'
      result.ranges.push(
        removesNode
          ? { from: part.pos, to: part.pos + part.node.nodeSize }
          : { from: part.from, to: part.to },
      )
    }
  }
  return result
}

function textLine(doc: ProseMirrorNode, content: Fragment): ProseMirrorNode {
  return doc.type.schema.nodes.exampleText!.create(null, content)
}

interface SelectedBlock {
  node: ProseMirrorNode
  pos: number
  /** 블록 안에서 글이 선택된 문단, 예문의 글, 하위 예문. `from`과 `to`는 선택된 글의 범위다. */
  parts: { node: ProseMirrorNode; pos: number; from: number; to: number }[]
}

/** 글이 선택된 블록만 찾는다. 끝이 닿기만 하고 글이 선택되지 않은 블록은 뺀다. */
function findSelectedBlocks(doc: ProseMirrorNode, from: number, to: number): SelectedBlock[] {
  const blocks: SelectedBlock[] = []
  doc.forEach((block, pos) => {
    if (pos >= to || pos + block.nodeSize <= from) return

    const parts: SelectedBlock['parts'] = []
    const addPart = (node: ProseMirrorNode, partPos: number) => {
      const start = partPos + 1
      const end = start + node.content.size
      const part = { node, pos: partPos, from: Math.max(start, from), to: Math.min(end, to) }
      // 빈 줄은 선택이 그 줄을 지나갔을 때만 선택한 것으로 본다.
      const isCrossed = start === end && from < start && to > end
      if (part.from < part.to || isCrossed) parts.push(part)
    }
    if (isExample(block)) block.forEach((child, offset) => addPart(child, pos + 1 + offset))
    else addPart(block, pos)

    if (parts.length > 0) blocks.push({ node: block, pos, parts })
  })
  return blocks
}

/** 예문의 글 처음부터 마지막 하위 예문의 끝까지 선택했는지 본다. */
function coversText(example: ProseMirrorNode, pos: number, from: number, to: number): boolean {
  return from <= pos + 2 && to >= pos + example.nodeSize - 2
}

/** 선택한 것을 지우고, 그 자리에 이어서 넣을 수 있는 위치를 돌려준다. */
export function removeSelectedContent(tr: Transaction, content: SelectedContent): Place {
  if (!content.hasWhole) {
    // 글만 선택했으면 앞뒤에 남은 글을 잇는 편집기의 기본 방식을 따른다.
    tr.deleteRange(content.text.from, content.text.to)
    const $from = tr.doc.resolve(tr.mapping.map(content.text.from))
    return { pos: Selection.near($from).from, isGap: false }
  }

  const ranges = mergeAdjacent(content.ranges)
  const first = ranges[0]!
  if (first.from === 0 && first.to === tr.doc.content.size) {
    tr.replaceWith(0, first.to, tr.doc.type.schema.nodes.paragraph!.create())
    return { pos: 1, isGap: false }
  }
  const isGap = !tr.doc.resolve(first.from).parent.inlineContent
  // 뒤에서부터 지우면 앞쪽의 위치가 그대로다.
  for (const { from, to } of ranges.reverse()) tr.delete(from, to)
  return { pos: first.from, isGap }
}

/** 지운 자리에 커서를 둔다. 바로 붙여 넣으면 제자리로 돌아오게, 앞에 남은 글을 먼저 찾는다. */
export function setCursorAt(tr: Transaction, { pos }: Place): Transaction {
  return tr.setSelection(Selection.near(tr.doc.resolve(pos), -1))
}

function mergeAdjacent(ranges: readonly Range[]): Range[] {
  const merged: Range[] = []
  for (const range of ranges) {
    const last = merged.at(-1)
    if (last && last.to === range.from) last.to = range.to
    else merged.push({ ...range })
  }
  return merged
}
