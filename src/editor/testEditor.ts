import type { Editor, JSONContent } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import type { CitationStyle } from '../bibliography/citation'
import { createEditor } from './createEditor'
import { getNumbering } from './exampleNumbering'
import { ExampleSelection } from './exampleSelection'

const KEY_CODES: Record<string, number> = {
  Enter: 13,
  Tab: 9,
  Backspace: 8,
  Delete: 46,
  ArrowUp: 38,
  ArrowDown: 40,
  ArrowLeft: 37,
  ArrowRight: 39,
  Home: 36,
  End: 35,
  Escape: 27,
  Process: 229,
}

/** jsdom에 없는 클립보드. 브라우저처럼 형식마다 글을 하나씩 담는다. */
export class TestClipboard {
  private readonly contents = new Map<string, string>()

  constructor(contents: Record<string, string> = {}) {
    for (const [type, text] of Object.entries(contents)) this.setData(type, text)
  }

  clearData() {
    this.contents.clear()
  }

  setData(type: string, text: string) {
    this.contents.set(type, text)
  }

  getData(type: string): string {
    return this.contents.get(type) ?? ''
  }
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
 * 인용도 화면에 보이는 글자를 `[김철수(2010)]`처럼 읽는다. 넣을 때는 `cite`를 쓴다.
 * 여럿을 가리키는 참조는 넣을 때 `[(3)+(4)+(5)]`처럼 `+`로 잇고, 읽을 때는 화면에 보이는 `[(3)~(5)]`로 읽는다.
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
      const keypress = new KeyboardEvent('keypress', { key: char, charCode: char.charCodeAt(0) })
      if (view.someProp('handleKeyPress', (handle) => handle(view, keypress))) continue
      const { from, to } = view.state.selection
      const insert = () => view.state.tr.insertText(char, from, to)
      const handled = view.someProp('handleTextInput', (handle) =>
        handle(view, from, to, char, insert),
      )
      if (!handled) view.dispatch(insert())
    }
  }

  /** 커서 자리에 인용을 넣는다. 쪽수가 있으면 `문헌의 id:쪽수`로 적는다. */
  cite(sources: string | readonly string[], style: CitationStyle = 'narrative') {
    const cited = [sources].flat().map((source) => {
      const [sourceId, pages = ''] = source.split(':')
      return { sourceId, pages }
    })
    this.editor.commands.insertContent({ type: 'citation', attrs: { cited, style } })
    this.editor.view.dispatch(closeHistory(this.editor.state.tr))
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

  /** 번호나 기호를 누르고 떼어서 예문이나 하위 예문을 통째로 선택한다. */
  click(text: string, nth = 0) {
    const options = { bubbles: true, cancelable: true, buttons: 1 }
    this.marker(text, nth).dispatchEvent(new MouseEvent('mousedown', options))
    window.dispatchEvent(new MouseEvent('mouseup', { ...options, buttons: 0 }))
  }

  marker(text: string, nth = 0): Element {
    const markers = [...this.dom.querySelectorAll('.example-marker, .sub-example-marker')]
    const found = markers.filter(({ textContent }) => textContent === text)[nth]
    if (!found) throw new Error(`${text} 표시가 없습니다.`)
    return found
  }

  /** 통째로 선택한 예문이나 하위 예문의 번호나 기호. 화면에 선택한 것으로 표시된 것을 읽는다. */
  selected(): string | null {
    const { selection } = this.editor.state
    const shown = [...this.dom.querySelectorAll('.selected')]
    if (!(selection instanceof ExampleSelection)) {
      if (shown.length > 0) throw new Error('선택하지 않은 것이 선택한 것으로 보입니다.')
      return null
    }
    if (shown.length !== 1 || shown[0] !== this.editor.view.nodeDOM(selection.from)) {
      throw new Error('선택한 것이 화면에 표시되지 않았습니다.')
    }
    return this.markerAt(selection.from)
  }

  /** 글이 `text`인 문단, 예문의 글, 하위 예문에 커서를 둔다. 자리를 정하지 않으면 글의 끝이다. */
  putCursor(text: string, offset = text.length, nth = 0) {
    this.editor.commands.setTextSelection(this.findLine(text, nth) + 1 + offset)
  }

  private findLine(text: string, nth = 0): number {
    const found: number[] = []
    this.editor.state.doc.descendants((node, pos) => {
      if (node.isTextblock && node.textContent === text) found.push(pos)
    })
    const pos = found[nth]
    if (pos === undefined) throw new Error(`글이 '${text}'인 줄이 없습니다.`)
    return pos
  }

  copy(): TestClipboard {
    return this.sendClipboard('copy', new TestClipboard())
  }

  cut(): TestClipboard {
    return this.sendClipboard('cut', new TestClipboard())
  }

  /** 클립보드의 내용을 붙인다. 글을 주면 편집기 밖에서 복사한 글로 본다. */
  paste(content: TestClipboard | string) {
    const clipboard =
      typeof content === 'string' ? new TestClipboard({ 'text/plain': content }) : content
    this.sendClipboard('paste', clipboard)
  }

  /**
   * 선택한 글을 글이 `text`인 줄의 `offset` 자리로 끌어서 놓는다. `outside`를 주면 편집기 밖의 글을 놓는다.
   * jsdom은 화면 위치를 계산하지 못하므로 놓은 자리를 직접 정한다.
   */
  drop(text: string, offset: number, outside?: string, options: MouseEventInit = {}): DragEvent {
    const { view } = this.editor
    const data = Object.assign(new TestClipboard(), { files: [] })
    const send = (type: string) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...options })
      this.dom.dispatchEvent(Object.assign(event, { dataTransfer: data }))
      return event as DragEvent
    }
    const pos = this.findLine(text) + 1 + offset
    const { posAtCoords } = view
    view.posAtCoords = () => ({ pos, inside: -1, affinity: 0 })
    if (outside === undefined) send('dragstart')
    else data.setData('text/plain', outside)
    const event = send('drop')
    view.posAtCoords = posAtCoords
    return event
  }

  /** 지우기 전에 묻는 창에 적힌 글. 창이 없으면 null이다. */
  question(): string | null {
    return this.dialog()?.querySelector('p')?.textContent ?? null
  }

  /** 떠 있는 창의 버튼을 누른다. */
  answer(label: '지우기' | '취소' | '복구하기' | '버리기' | '그대로 복사' | '확인') {
    const buttons = [...(this.dialog()?.querySelectorAll('button') ?? [])]
    const button = buttons.find(({ textContent }) => textContent === label)
    if (!button) throw new Error(`[${label}] 버튼이 없습니다.`)
    button.click()
  }

  dialog(): HTMLDialogElement | null {
    return document.querySelector<HTMLDialogElement>('dialog[open]')
  }

  private sendClipboard(type: string, clipboardData: TestClipboard): TestClipboard {
    const event = new Event(type, { bubbles: true, cancelable: true })
    this.dom.dispatchEvent(Object.assign(event, { clipboardData }))
    return clipboardData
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
        const texts: readonly string[] = node.attrs.targetIds
        const ids = texts.map((text) => idByText.get(text) ?? 'missing')
        tr.setNodeAttribute(pos, 'targetIds', ids)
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
      if (['reference', 'citation'].includes(block.nodeAt(offset)?.type.name ?? '')) {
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
      if (part.startsWith('[')) {
        return { type: 'reference', attrs: { targetIds: part.slice(1, -1).split('+') } }
      }
      return { type: 'text', text: part }
    })
}
