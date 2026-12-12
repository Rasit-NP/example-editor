import type { Editor, JSONContent } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import { createEditor } from './createEditor'
import { getNumbering } from './exampleNumbering'

const KEY_CODES: Record<string, number> = {
  Enter: 13,
  Tab: 9,
  Backspace: 8,
  Delete: 46,
  ArrowUp: 38,
  ArrowDown: 40,
  ArrowRight: 39,
  Escape: 27,
  Process: 229,
}

/**
 * 테스트에서 편집기를 조작하고 결과를 글로 읽는 도구.
 *
 * 문서는 본문 문단, 예문의 글, 하위 예문 하나를 한 줄로 적는다.
 * ```
 * 일반 문단
 * (1) 예문
 * 가. 하위 예문
 * (2) 
 * 가. 글이 빈 예문의 하위 예문
 * ```
 * `|`는 커서다. 두 번 쓰면 그 사이를 선택한 것이다. `/`는 줄바꿈이다.
 * `[(1가)]`는 화면에 `(1가)`로 보이는 참조다. 없는 번호를 쓰면 오류 참조가 된다.
 */
export class TestEditor {
  readonly element = document.createElement('div')
  readonly editor: Editor

  constructor(...lines: string[]) {
    document.body.append(this.element)
    this.editor = createEditor(this.element)
    if (lines.length > 0) this.load(lines)
  }

  destroy() {
    this.editor.destroy()
    this.element.remove()
  }

  get dom(): HTMLElement {
    return this.editor.view.dom
  }

  /** 문서 구조와 커서는 문서에서, 번호와 기호와 참조의 글자는 화면에서 읽는다. */
  lines(): string[] {
    const { doc } = this.editor.state
    const result: string[] = []
    doc.forEach((block, pos) => {
      if (block.type.name !== 'example') {
        result.push(this.textOf(block, pos))
        return
      }
      block.forEach((child, offset) => {
        const childPos = pos + 1 + offset
        const marker = this.markerAt(child.type.name === 'subExample' ? childPos : pos)
        result.push(`${marker} ${this.textOf(child, childPos)}`)
      })
    })
    return result
  }

  /** 문서 순서대로 늘어놓은 예문과 하위 예문의 id */
  ids(): string[] {
    const ids: string[] = []
    this.editor.state.doc.descendants((node) => {
      if ('id' in node.attrs) ids.push(node.attrs.id)
    })
    return ids
  }

  /** 실제 keydown 이벤트를 보낸다. 편집기가 키를 처리했으면 true를 돌려준다. */
  press(key: string, options: KeyboardEventInit = {}): boolean {
    const event = new KeyboardEvent('keydown', {
      key,
      keyCode: KEY_CODES[key] ?? key.toUpperCase().charCodeAt(0),
      bubbles: true,
      cancelable: true,
      ...options,
    })
    return !this.dom.dispatchEvent(event)
  }

  /** 키보드로 한 글자씩 입력하는 것과 같은 경로로 글을 넣는다. */
  type(text: string) {
    for (const char of text) {
      const { view } = this.editor
      const { from, to } = view.state.selection
      const insert = () => view.state.tr.insertText(char, from, to)
      const handled = view.someProp('handleTextInput', (handle) =>
        handle(view, from, to, char, insert),
      )
      if (!handled) view.dispatch(insert())
    }
  }

  /** 커서가 있는 빈 자리에 글을 조합하는 중이라 화면만 바뀐 상태를 만든다. */
  compose(text: string): { end: () => void } {
    const { view } = this.editor
    view.focus()
    view.dom.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
    const { node } = view.domAtPos(view.state.selection.from)
    const textNode = document.createTextNode(text)
    ;(node as Element).replaceChildren(textNode)
    document.getSelection()?.collapse(textNode, text.length)
    view.dom.dispatchEvent(new CompositionEvent('compositionupdate', { bubbles: true, data: text }))
    return {
      end: () => view.dom.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })),
    }
  }

  undo() {
    this.editor.commands.undo()
  }

  redo() {
    this.editor.commands.redo()
  }

  private load(lines: string[]) {
    const content: JSONContent[] = []
    for (const line of lines) {
      const match = /^(\(\d+\) )?([가-힣]\. )?(.*)$/.exec(line)
      const [, number, label, text = ''] = match ?? []
      if (number && label) throw new Error(`하위 예문은 예문 번호와 다른 줄에 적습니다: ${line}`)
      if (number) content.push({ type: 'example', content: [] })
      const type = label ? 'subExample' : number ? 'exampleText' : 'paragraph'
      const block = { type, content: parseText(text) }
      if (type === 'paragraph') content.push(block)
      else content.at(-1)?.content?.push(block)
    }
    this.editor.commands.setContent(
      { type: 'doc', content },
      { errorOnInvalidContent: true },
    )

    const { tr } = this.editor.state
    const idByText = new Map(
      [...getNumbering(this.editor.state)].map(([id, { referenceText }]) => [referenceText, id]),
    )
    const marks: number[] = []
    this.editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'reference') {
        tr.setNodeAttribute(pos, 'targetId', idByText.get(node.attrs.targetId) ?? 'missing')
      }
      for (const { index } of (node.text ?? '').matchAll(/\|/g)) marks.push(pos + index)
    })
    for (const pos of [...marks].reverse()) tr.delete(pos, pos + 1)
    const [anchor = 1, head = anchor + 1] = marks
    tr.setSelection(TextSelection.create(tr.doc, anchor, head - 1))
    this.editor.view.dispatch(tr)
    // 준비한 내용과 테스트할 동작이 한꺼번에 실행 취소되지 않게 나눈다.
    this.editor.view.dispatch(closeHistory(this.editor.state.tr))
  }

  private markerAt(pos: number): string {
    const dom = this.editor.view.nodeDOM(pos)
    return (dom as HTMLElement).firstElementChild?.textContent ?? ''
  }

  private textOf(block: ProseMirrorNode, pos: number): string {
    const { from, to } = this.editor.state.selection
    let text = ''
    for (let offset = 0; offset <= block.content.size; offset++) {
      if (pos + 1 + offset === from) text += '|'
      if (from !== to && pos + 1 + offset === to) text += '|'
      if (block.nodeAt(offset)?.type.name === 'reference') {
        text += `[${this.editor.view.nodeDOM(pos + 1 + offset)?.textContent}]`
        continue
      }
      text += block.textBetween(offset, Math.min(offset + 1, block.content.size), '', '/')
    }
    return text
  }
}

function parseText(text: string): JSONContent[] {
  return text
    .split(/(\/|\[[^\]]*\])/)
    .filter((part) => part !== '')
    .map((part) => {
      if (part === '/') return { type: 'hardBreak' }
      // 문서를 불러온 다음에 번호를 대상의 id로 바꾼다.
      if (part.startsWith('[')) return { type: 'reference', attrs: { targetId: part.slice(1, -1) } }
      return { type: 'text', text: part }
    })
}
