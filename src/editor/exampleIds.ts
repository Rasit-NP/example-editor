import { Extension } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'

export function createId(): string {
  return crypto.randomUUID()
}

/**
 * 모든 예문과 하위 예문이 서로 다른 id를 갖게 한다.
 * 노드를 만드는 명령은 id를 직접 붙인다. 이 확장은 붙여넣기처럼 다른 경로로 들어온
 * 노드에 id가 없거나, 이미 앞에 나온 id와 겹치면 새 id를 발급한다.
 */
export const ExampleIds = Extension.create({
  name: 'exampleIds',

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
