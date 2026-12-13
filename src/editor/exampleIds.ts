import { Extension } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Transform } from '@tiptap/pm/transform'

export function createId(): string {
  return crypto.randomUUID()
}

/**
 * 모든 예문과 하위 예문이 서로 다른 id를 갖게 한다.
 * 노드를 만드는 명령은 id를 직접 붙이고, 붙여넣기는 원본과 사본을 가려서 id를 정한다(`pasteContent.ts`).
 * 이 확장은 마지막 안전장치다. 다른 경로로 들어온 노드에 id가 없거나 앞에 나온 id와 겹치면 새로 발급한다.
 */
export const ExampleIds = Extension.create({
  name: 'exampleIds',

  /**
   * 편집기의 기본 기능은 전체를 선택한 채 한 동작으로 문서가 비면 남은 블록의 속성을 초기화한다.
   * 그러면 하위 예문이 id를 잃고 다시 실행할 때마다 새 id를 받아서 참조가 끊어지므로,
   * 예문이 남아 있는 문서에서는 그 기능을 쓰지 않는다.
   */
  dispatchTransaction({ transaction, next }) {
    if (hasExample(transaction.doc)) transaction.setMeta('preventClearDocument', true)
    next(transaction)
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('exampleIds'),
        appendTransaction: (transactions, _oldState, newState) => {
          if (!transactions.some((transaction) => transaction.docChanged)) return null

          const positions = findNodesNeedingId(newState.doc)
          if (positions.length === 0) return null

          const { tr } = newState
          for (const pos of positions) tr.setNodeAttribute(pos, 'id', createId())
          return tr
        },
      }),
    ]
  },
})

/** 파일에서 읽은 문서처럼 편집기를 거치지 않은 문서의 없거나 겹친 id를 새로 발급한다. */
export function renewMissingIds(doc: ProseMirrorNode): { doc: ProseMirrorNode; count: number } {
  const positions = findNodesNeedingId(doc)
  const transform = new Transform(doc)
  for (const pos of positions) transform.setNodeAttribute(pos, 'id', createId())
  return { doc: transform.doc, count: positions.length }
}

function hasExample(doc: ProseMirrorNode): boolean {
  return doc.children.some((block) => block.type.name === 'example')
}

function findNodesNeedingId(doc: ProseMirrorNode): number[] {
  const seen = new Set<string>()
  const positions: number[] = []

  doc.descendants((node, pos) => {
    if (node.type.name === 'example' || node.type.name === 'subExample') {
      const id: string | null = node.attrs.id
      if (!id || seen.has(id)) positions.push(pos)
      else seen.add(id)
    }
    return !node.isTextblock
  })
  return positions
}
