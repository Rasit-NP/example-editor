import type { Editor } from '@tiptap/core'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createEditor } from './createEditor'

describe('createEditor', () => {
  let element: HTMLElement
  let editor: Editor

  beforeEach(() => {
    element = document.createElement('div')
    document.body.append(element)
    editor = createEditor(element)
  })

  afterEach(() => {
    editor.destroy()
    element.remove()
  })

  /** 키보드로 한 글자씩 입력하는 것과 같은 경로로 글을 넣는다. */
  function type(text: string) {
    for (const char of text) {
      const { view } = editor
      const { from, to } = view.state.selection
      const insert = () => view.state.tr.insertText(char, from, to)
      const handled = view.someProp('handleTextInput', (handle) =>
        handle(view, from, to, char, insert),
      )
      if (!handled) view.dispatch(insert())
    }
  }

  it('입력할 수 있는 빈 편집기를 띄운다', () => {
    const content = element.querySelector('[contenteditable="true"]')

    expect(content).not.toBeNull()
    expect(content?.getAttribute('aria-label')).toBe('본문')
    expect(editor.isEditable).toBe(true)
    expect(editor.isEmpty).toBe(true)
  })

  it('한글 텍스트를 넣으면 문서와 화면에 반영된다', () => {
    editor.commands.insertContent('철수가 밥을 먹었다.')

    expect(editor.getJSON()).toEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: '철수가 밥을 먹었다.' }],
        },
      ],
    })
    expect(element.textContent).toBe('철수가 밥을 먹었다.')
  })

  it('인라인 서식은 굵게와 밑줄만 지원한다', () => {
    expect(Object.keys(editor.schema.marks).sort()).toEqual(['bold', 'underline'])
    expect(Object.keys(editor.schema.nodes).sort()).toEqual(['doc', 'paragraph', 'text'])
  })

  it('비문 표시로 쓴 별표를 서식으로 바꾸지 않는다', () => {
    type('**철수가 밥이 먹었다**')

    expect(editor.getText()).toBe('**철수가 밥이 먹었다**')
    expect(editor.getHTML()).toBe('<p>**철수가 밥이 먹었다**</p>')
  })

  it('입력을 실행 취소하고 다시 실행한다', () => {
    editor.commands.insertContent('예문')

    editor.commands.undo()
    expect(editor.getText()).toBe('')

    editor.commands.redo()
    expect(editor.getText()).toBe('예문')
  })
})
