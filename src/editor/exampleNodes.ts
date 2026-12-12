import { Node, type Attribute } from '@tiptap/core'
import { HardBreak } from '@tiptap/extension-hard-break'
import { createNumberedNodeView } from './numberedNodeView'

/** 예문과 하위 예문에 들어가는 글. 일반 문단과 달리 줄바꿈도 들어간다. */
const EXAMPLE_INLINE_CONTENT = '(inline | hardBreak)*'

/** 비어 있거나 겹친 id는 `ExampleIds`가 새로 발급한다. */
const idAttribute: Attribute = {
  default: null,
  parseHTML: (element) => element.getAttribute('data-id'),
  renderHTML: ({ id }) => (id ? { 'data-id': id } : {}),
}

/** 번호가 붙는 예문. 예문의 글이 항상 하나 있고(비어 있어도 된다), 하위 예문이 그 뒤를 따른다. */
export const Example = Node.create({
  name: 'example',
  group: 'block',
  content: 'exampleText subExample*',
  // 통째로 선택하는 것은 `ExampleSelection`만 쓴다. Ctrl을 누른 채 글을 눌러도 노드가 선택되지 않게 한다.
  selectable: false,

  addAttributes() {
    return { id: idAttribute }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="example"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', { 'data-type': 'example', ...HTMLAttributes }, 0]
  },

  addNodeView() {
    return createNumberedNodeView('example')
  },
})

/** 예문의 글 */
export const ExampleText = Node.create({
  name: 'exampleText',
  content: EXAMPLE_INLINE_CONTENT,
  selectable: false,

  parseHTML() {
    return [{ tag: 'div[data-type="example-text"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', { 'data-type': 'example-text', ...HTMLAttributes }, 0]
  },
})

/** 예문 안에서 기호가 붙는 하위 예문 */
export const SubExample = Node.create({
  name: 'subExample',
  content: EXAMPLE_INLINE_CONTENT,
  selectable: false,

  addAttributes() {
    return { id: idAttribute }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="sub-example"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', { 'data-type': 'sub-example', ...HTMLAttributes }, 0]
  },

  addNodeView() {
    return createNumberedNodeView('sub-example')
  },
})

/** 예문과 하위 예문 안의 줄바꿈 */
export const ExampleLineBreak = HardBreak.extend({
  // `inline`에 넣지 않아야 일반 문단에 들어가지 않는다.
  group: 'lineBreak',

  parseHTML() {
    // 자리를 가리지 않으면 일반 문단에 붙여 넣은 `<br>`을 담으려고 새 예문이 만들어진다.
    return [{ tag: 'br', context: 'exampleText/|subExample/' }]
  },

  addKeyboardShortcuts() {
    // 기본값인 Ctrl+Enter는 새 예문에 쓴다. Shift+Enter는 `ExampleKeymap`에서 처리한다.
    return {}
  },
})
