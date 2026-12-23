import { Node } from '@tiptap/core'
import {
  isCitationStyle,
  isCitedSourceList,
  type CitationStyle,
  type CitedSource,
} from '../bibliography/citation'
import { createChipNodeView } from './chipNodeView'

/** 인용 노드에 저장하는 값 */
export interface CitationAttrs {
  /** 가리키는 문헌과 문헌마다의 쪽수. 고른 순서대로다. */
  cited: readonly CitedSource[]
  style: CitationStyle
}

/**
 * 참고문헌의 문헌을 가리키는 인용. 가리키는 문헌의 id, 쪽수, 모양만 저장하고 글자는 저장하지 않는다.
 * 지워진 문헌의 id도 그대로 두어서, 되돌아오면 다시 보인다.
 * 보여 줄 글자는 `CitationDisplay`가 글이나 문헌이 바뀔 때마다 decoration으로 전한다.
 */
export const Citation = Node.create({
  name: 'citation',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      cited: {
        default: [],
        parseHTML: readCited,
        renderHTML: ({ cited }) => ({ 'data-cited': JSON.stringify(cited) }),
        // 파일을 읽을 때 담을 수 없는 값이 있으면 버리지 않고 열기를 거절하게 한다.
        validate: (value: unknown) => {
          if (!isCitedSourceList(value)) throw new RangeError('읽을 수 없는 인용이 있습니다.')
        },
      },
      style: {
        default: 'narrative',
        parseHTML: (element) => {
          const style = element.getAttribute('data-style')
          return isCitationStyle(style) ? style : 'narrative'
        },
        renderHTML: ({ style }) => ({ 'data-style': style }),
        validate: (value: unknown) => {
          if (!isCitationStyle(value)) throw new RangeError('읽을 수 없는 인용이 있습니다.')
        },
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-type="citation"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', { 'data-type': 'citation', ...HTMLAttributes }]
  },

  addNodeView() {
    return createChipNodeView('citation')
  },
})

function readCited(element: HTMLElement): readonly CitedSource[] {
  try {
    const cited: unknown = JSON.parse(element.getAttribute('data-cited') ?? '')
    return isCitedSourceList(cited) ? cited : []
  } catch {
    return []
  }
}
