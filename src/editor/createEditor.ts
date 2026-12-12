import { Editor } from '@tiptap/core'
import { Bold } from '@tiptap/extension-bold'
import { Document } from '@tiptap/extension-document'
import { Paragraph } from '@tiptap/extension-paragraph'
import { Text } from '@tiptap/extension-text'
import { Underline } from '@tiptap/extension-underline'
import { UndoRedo } from '@tiptap/extensions'
import { ExampleIds } from './exampleIds'
import { ExampleKeymap } from './exampleKeymap'
import { Example, ExampleLineBreak, ExampleText, SubExample } from './exampleNodes'
import { ExampleNumbering } from './exampleNumbering'

/** 주어진 요소 안에 빈 문서로 시작하는 편집기를 만든다. */
export function createEditor(element: HTMLElement): Editor {
  return new Editor({
    element,
    extensions: [
      Document,
      Paragraph,
      Text,
      Bold,
      Underline,
      UndoRedo,
      Example,
      ExampleText,
      SubExample,
      ExampleLineBreak,
      ExampleIds,
      ExampleNumbering,
      ExampleKeymap,
    ],
    // `**글자**`를 굵게로 바꾸는 식의 마크다운 자동 변환을 끈다.
    // 한국어학 논문에서 `*`는 비문 표시이므로 입력한 그대로 남아야 한다.
    enableInputRules: false,
    enablePasteRules: false,
    editorProps: {
      attributes: { 'aria-label': '본문' },
    },
  })
}
