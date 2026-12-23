import { Editor } from '@tiptap/core'
import { Bold } from '@tiptap/extension-bold'
import { Paragraph } from '@tiptap/extension-paragraph'
import { Text } from '@tiptap/extension-text'
import { Underline } from '@tiptap/extension-underline'
import { UndoRedo } from '@tiptap/extensions'
import { DEFAULT_DOCUMENT_SETTINGS, type DocumentSettings } from '../storage/documentSettings'
import { DocumentWithBibliography } from './bibliography'
import { Citation } from './citation'
import { CitationDisplay } from './citationDisplay'
import { CitationPicker } from './citationPicker'
import { Clipboard } from './clipboard'
import { DeleteWarning } from './deleteWarning'
import { ExampleIds } from './exampleIds'
import { ExampleKeymap } from './exampleKeymap'
import { Example, ExampleLineBreak, ExampleText, SubExample } from './exampleNodes'
import { ExampleNumbering } from './exampleNumbering'
import { ExampleSelecting } from './exampleSelecting'
import { JosaAdjust } from './josaAdjust'
import { Reference } from './reference'
import { ReferencePicker } from './referencePicker'

/** 주어진 요소 안에 빈 문서와 주어진 표기 설정으로 시작하는 편집기를 만든다. */
export function createEditor(
  element: HTMLElement,
  settings: Readonly<DocumentSettings> = DEFAULT_DOCUMENT_SETTINGS,
): Editor {
  return new Editor({
    element,
    extensions: [
      DocumentWithBibliography,
      Paragraph,
      Text,
      Bold,
      Underline,
      UndoRedo,
      Example,
      ExampleText,
      SubExample,
      ExampleLineBreak,
      Reference,
      Citation,
      ExampleIds,
      ExampleNumbering.configure({ settings: settings.numbering }),
      CitationDisplay.configure({ settings: settings.bibliography }),
      JosaAdjust,
      ExampleKeymap,
      ExampleSelecting,
      Clipboard,
      DeleteWarning,
      ReferencePicker,
      CitationPicker,
    ],
    // `**글자**`를 굵게로 바꾸는 식의 마크다운 자동 변환을 끈다.
    // 한국어학 논문에서 `*`는 비문 표시이므로 입력한 그대로 남아야 한다.
    enableInputRules: false,
    enablePasteRules: false,
    editorProps: {
      attributes: { 'aria-label': '본문' },
      // 화면 위에 붙어 있는 파일 줄과 도구 모음(합쳐서 96px)이 커서를 가리지 않게 여유를 두고 넘긴다.
      scrollThreshold: { top: 104, right: 0, bottom: 0, left: 0 },
      scrollMargin: { top: 112, right: 5, bottom: 24, left: 5 },
    },
  })
}
