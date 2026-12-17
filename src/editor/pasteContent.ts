import { Fragment, Slice, type Node as ProseMirrorNode, type Schema } from '@tiptap/pm/model'
import { Selection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import { ReplaceStep } from '@tiptap/pm/transform'
import { isExample, isSubExample, startAction } from './exampleCommands'
import { createId } from './exampleIds'
import { ExampleSelection } from './exampleSelection'
import { readSelectedContent, removeSelectedContent, type Place } from './selectedContent'

/**
 * 선택한 자리에 내용을 붙여 넣는다. `nodes`는 `readSelectedContent`가 나눈 것과 같은 모양이다.
 * 통째로 선택한 예문이나 하위 예문은 지우지 않고 그 다음에 넣고, 끌어서 선택한 글은 지우고 넣는다.
 */
export function pasteContent(state: EditorState, nodes: readonly ProseMirrorNode[]): Transaction {
  const tr = startAction(state)
  return insertContent(tr, findPlace(tr, state.selection, nodes), nodes)
}

function findPlace(
  tr: Transaction,
  selection: Selection,
  nodes: readonly ProseMirrorNode[],
): Place {
  if (selection instanceof ExampleSelection) {
    const after = selection.to
    // 예문을 선택하고 하위 예문을 붙이면 그 예문의 마지막 하위 예문이 된다.
    const goesInside =
      isExample(selection.node) && nodes.some(isSubExample) && !nodes.some(isExample)
    return { pos: goesInside ? after - 1 : after, isGap: true }
  }
  // 예문의 글을 모두 선택하고 예문을 붙이면, 빈 예문을 남기지 않고 통째로 바꾼다.
  const wholeText = !nodes.every(isTextOnly)
  const selected = readSelectedContent(tr.doc, selection, { wholeText })
  return selected ? removeSelectedContent(tr, selected) : { pos: selection.head, isGap: false }
}

/**
 * `place`에 내용을 넣고 그 끝에 커서를 둔다. 넣을 것이 없으면 문서를 바꾸지 않는다.
 * 글만 있으면 커서 자리에 잇고, 예문이나 하위 예문이 있으면 커서가 있는 것 아래에 문서 순서대로 넣는다.
 */
export function insertContent(
  tr: Transaction,
  place: Place,
  copied: readonly ProseMirrorNode[],
): Transaction {
  const nodes = renewIds(copied, tr.doc)
  const { isGap } = place
  // 놓은 자리처럼 글 밖일 수 있는 위치는 가까운 글로 옮긴다.
  const pos = isGap ? place.pos : Selection.near(tr.doc.resolve(place.pos), -1).head
  const $pos = tr.doc.resolve(pos)
  const isInExample = $pos.depth > 0 && isExample($pos.node(1))

  if (nodes.every(isTextOnly)) {
    if (isGap) insertBlocks(tr, pos, nodes.flatMap(isInExample ? toSubExamples : toBlocks))
    else insertText(tr, pos, nodes)
  } else if (isInExample && !nodes.some(isExample)) {
    const isInSubExample = $pos.depth > 1 && isSubExample($pos.node(2))
    const below = isGap ? pos : isInSubExample ? $pos.after(2) : $pos.end(1)
    insertBlocks(tr, below, nodes.flatMap(toSubExamples))
  } else {
    const below = $pos.depth > 0 ? $pos.after(1) : pos
    const isEmptyParagraph = !isInExample && $pos.depth > 0 && $pos.parent.content.size === 0
    const from = isEmptyParagraph ? $pos.before(1) : below
    insertBlocks(tr, from, nodes.flatMap(toBlocks), below)
  }
  return tr.scrollIntoView()
}

/** 예문이나 하위 예문에서 옮긴 글이거나 본문인지 본다. */
function isTextOnly(node: ProseMirrorNode): boolean {
  return !isExample(node) && !isSubExample(node)
}

/**
 * 이미 문서에 있는 예문이나 하위 예문을 붙이면 복제이므로 새 id를 발급한다.
 * 함께 붙이는 참조 중 그것을 가리키던 것도 새 id를 가리키게 바꾼다.
 */
function renewIds(nodes: readonly ProseMirrorNode[], doc: ProseMirrorNode): ProseMirrorNode[] {
  const used = new Set<string>()
  forEachNumbered(doc.content, ({ attrs }) => used.add(attrs.id))

  const renewed = new Map<string, string>()
  forEachNumbered(Fragment.from(nodes), ({ attrs }) => {
    if (used.has(attrs.id)) renewed.set(attrs.id, createId())
  })
  if (renewed.size === 0) return [...nodes]

  const renew = (node: ProseMirrorNode): ProseMirrorNode => {
    if (node.isText) return node
    let { attrs } = node
    if (renewed.has(attrs.id)) attrs = { ...attrs, id: renewed.get(attrs.id) }
    if (node.type.name === 'reference') {
      // 묶음·범위 참조는 가리키는 것마다 따로 본다. 함께 붙인 것만 사본을 가리킨다.
      const targetIds: readonly string[] = attrs.targetIds
      attrs = { ...attrs, targetIds: targetIds.map((target) => renewed.get(target) ?? target) }
    }
    return node.type.create(attrs, node.children.map(renew), node.marks)
  }
  return nodes.map(renew)
}

function forEachNumbered(content: Fragment, visit: (node: ProseMirrorNode) => void) {
  content.descendants((node) => {
    if (isExample(node) || isSubExample(node)) visit(node)
    return !node.isTextblock
  })
}

/** 문서 바로 아래에 놓을 수 있는 예문과 문단으로 바꾼다. */
function toBlocks(node: ProseMirrorNode): ProseMirrorNode[] {
  const { example, exampleText, paragraph } = node.type.schema.nodes
  // 새 예문이 하위 예문의 id를 이어받아서, 잘라낸 것이면 참조가 따라온다.
  if (isSubExample(node)) {
    return [example!.create({ id: node.attrs.id }, exampleText!.create(null, node.content))]
  }
  if (node.type !== exampleText) return [node]
  return splitAtLineBreaks(node.content).map((line) => paragraph!.create(null, line))
}

/** 예문 안에 놓을 수 있는 하위 예문으로 바꾼다. 빈 줄은 뺀다. */
function toSubExamples(node: ProseMirrorNode): ProseMirrorNode[] {
  if (isSubExample(node)) return [node]
  return node.content.size > 0 ? [createSubExample(node.type.schema, node.content)] : []
}

function createSubExample(schema: Schema, content: Fragment): ProseMirrorNode {
  return schema.nodes.subExample!.create({ id: createId() }, content)
}

/** 본문에는 줄바꿈이 들어가지 않으므로 줄마다 나눈다. 빈 줄은 뺀다. */
function splitAtLineBreaks(content: Fragment): Fragment[] {
  const lines: ProseMirrorNode[][] = [[]]
  content.forEach((node) => {
    if (node.type.name === 'hardBreak') lines.push([])
    else lines.at(-1)!.push(node)
  })
  return lines.filter((line) => line.length > 0).map((line) => Fragment.from(line))
}

function insertBlocks(tr: Transaction, from: number, blocks: ProseMirrorNode[], to = from) {
  if (blocks.length === 0) return
  const content = Fragment.from(blocks)
  tr.replaceWith(from, to, content)
  tr.setSelection(Selection.near(tr.doc.resolve(from + content.size), -1))
}

/** 커서 자리에 글을 넣는다. 여러 줄이면 커서가 있는 곳에 따라 나눈다. */
function insertText(tr: Transaction, pos: number, nodes: readonly ProseMirrorNode[]) {
  const { parent, parentOffset } = tr.doc.resolve(pos)
  const { schema } = parent.type
  const { hardBreak, paragraph } = schema.nodes
  const isParagraph = parent.type === paragraph

  const lines = isParagraph
    ? trimEmpty(nodes.flatMap(toBlocks).map(({ content }) => content))
    : nodes.map(({ content }) => content).filter(({ size }) => size > 0)
  const last = lines.at(-1)
  if (!last) return

  const insertInline = (at: number, content: Fragment) => {
    tr.insert(at, content)
    tr.setSelection(TextSelection.create(tr.doc, at + content.size))
  }
  if (lines.length === 1) {
    insertInline(pos, last)
  } else if (!isParagraph && !isSubExample(parent)) {
    const joined = lines.reduce((before, line) => before.addToEnd(hardBreak!.create()).append(line))
    insertInline(pos, joined)
  } else if (isSubExample(parent) && parentOffset === 0 && parent.content.size > 0) {
    // 맨 앞에 넣으면 원래 글이 모두 뒤로 간다. 원래 글이 id를 지키도록 앞에 새 하위 예문을 끼운다.
    const before = Fragment.from(lines.slice(0, -1).map((line) => createSubExample(schema, line)))
    tr.insert(pos - 1, before)
    insertInline(pos + before.size, last)
  } else {
    // 첫 줄은 커서 앞의 글에, 마지막 줄은 커서 뒤의 글에 잇는다.
    const blocks = lines.map((line) =>
      isParagraph ? paragraph!.create(null, line) : createSubExample(schema, line),
    )
    const slice = new Slice(Fragment.from(blocks), 1, 1)
    tr.step(new ReplaceStep(pos, pos, slice))
    tr.setSelection(TextSelection.create(tr.doc, pos + slice.size))
  }
}

/** 앞뒤의 빈 줄을 뺀다. */
function trimEmpty(lines: Fragment[]): Fragment[] {
  const filled = lines.flatMap(({ size }, index) => (size > 0 ? [index] : []))
  return filled.length > 0 ? lines.slice(filled[0], filled.at(-1)! + 1) : []
}
