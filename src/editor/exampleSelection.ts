import type { Node as ProseMirrorNode, ResolvedPos } from '@tiptap/pm/model'
import { Selection, SelectionRange, TextSelection } from '@tiptap/pm/state'
import type { Mappable } from '@tiptap/pm/transform'
import { isExample, isSubExample } from './exampleCommands'

/**
 * 예문이나 하위 예문 하나를 번호나 기호까지 통째로 고른 선택
 *
 * 선택한 범위는 예문 전체지만 `$head`는 그 글의 끝에 둔다. 그래서 커서가 있는 곳을 기준으로 하는
 * 명령이 그대로 동작하고, 브라우저의 커서도 글 안에 있어서 한글을 조합해도 선택한 것이 지워지지 않는다.
 */
export class ExampleSelection extends Selection {
  readonly node: ProseMirrorNode

  /** `$pos`는 예문이나 하위 예문의 바로 앞이다. */
  constructor($pos: ResolvedPos) {
    const node = $pos.nodeAfter
    if (!canSelect(node)) throw new RangeError('예문이나 하위 예문이 아닙니다.')
    const textblock = node.isTextblock ? node : node.child(0)
    const $textEnd = $pos.doc.resolve(findTextStart(node, $pos.pos) + textblock.content.size)
    const $end = $pos.doc.resolve($pos.pos + node.nodeSize)
    super($textEnd, $textEnd, [new SelectionRange($pos, $end)])
    this.node = node
    // 글 안에 있는 커서가 깜박이지 않게 한다.
    this.visible = false
  }

  static create(doc: ProseMirrorNode, pos: number): ExampleSelection {
    return new ExampleSelection(doc.resolve(pos))
  }

  static override fromJSON(doc: ProseMirrorNode, json: { pos: number }): ExampleSelection {
    return ExampleSelection.create(doc, json.pos)
  }

  /** 글의 맨 앞에 놓인 커서 */
  get cursorAtStart(): TextSelection {
    return TextSelection.create(this.$head.doc, findTextStart(this.node, this.from))
  }

  /** 글의 맨 뒤에 놓인 커서 */
  get cursorAtEnd(): TextSelection {
    return TextSelection.create(this.$head.doc, this.head)
  }

  map(doc: ProseMirrorNode, mapping: Mappable): Selection {
    const { pos, deleted } = mapping.mapResult(this.from)
    return restore(doc, pos, deleted)
  }

  eq(other: Selection): boolean {
    return other instanceof ExampleSelection && other.from === this.from
  }

  toJSON() {
    return { type: 'example', pos: this.from }
  }

  override getBookmark() {
    return new ExampleBookmark(this.from)
  }
}

Selection.jsonID('example', ExampleSelection)

/** 실행 취소 기록에 남기는 선택 */
class ExampleBookmark {
  readonly pos: number

  constructor(pos: number) {
    this.pos = pos
  }

  map(mapping: Mappable): ExampleBookmark {
    return new ExampleBookmark(mapping.map(this.pos))
  }

  resolve(doc: ProseMirrorNode): Selection {
    return restore(doc, this.pos, false)
  }
}

function restore(doc: ProseMirrorNode, pos: number, deleted: boolean): Selection {
  const $pos = doc.resolve(pos)
  return !deleted && canSelect($pos.nodeAfter) ? new ExampleSelection($pos) : Selection.near($pos)
}

function canSelect(node: ProseMirrorNode | null): node is ProseMirrorNode {
  return node !== null && (isExample(node) || isSubExample(node))
}

function findTextStart(node: ProseMirrorNode, pos: number): number {
  // 하위 예문은 글을 바로 담고, 예문은 첫 자식인 예문의 글에 담는다.
  return pos + (node.isTextblock ? 1 : 2)
}
