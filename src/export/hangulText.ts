import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import {
  formatListedSource,
  resolveCitation,
  type CitableSources,
} from '../bibliography/citation'
import { toPlainText, type TextRun } from '../bibliography/format'
import { resolveReference, type Numbering, type ReferenceSettings } from '../numbering/numbering'

/** 번호, 기호, 참조, 인용이 글자로 확정된 글. 두 형식의 글자와 줄은 같다. */
export interface HangulText {
  text: string
  html: string
}

/** 일반 텍스트의 줄바꿈. Windows의 다른 프로그램이 줄을 알아보는 글자이고, 브라우저가 바꿔 주지 않는다. */
const LINE_END = '\r\n'

/** 본문에서 하위 예문까지 들여 쓰는 탭. 예문과 하위 예문 안에서 바꾼 줄도 이 자리에서 시작한다. */
const SUB_EXAMPLE_INDENT = '\t\t'

/** 참고문헌 목록 위에 쓰는 제목 */
const BIBLIOGRAPHY_TITLE = '참고문헌'

/** 한글에 들어갈 한 줄 */
interface Line {
  /** 글보다 앞에 오는 탭, 번호, 기호 */
  prefix: string
  content: readonly ProseMirrorNode[]
}

/**
 * 본문, 예문, 예문의 글, 하위 예문을 한글에 붙일 글로 바꾼다.
 * 번호는 다시 매기지 않고 문서 전체에서 매긴 `numbering`을 쓰므로 문서의 일부만 주어도 된다.
 * 인용의 글자를 만드는 `citable`도 문서 전체의 것이다.
 */
export function toHangulText(
  nodes: readonly ProseMirrorNode[],
  numbering: Numbering,
  settings: Readonly<ReferenceSettings>,
  citable: CitableSources,
): HangulText {
  const lines = nodes.flatMap((node) => toLines(node, numbering))
  const getText = ({ type, attrs, text }: ProseMirrorNode): string => {
    if (type.name === 'reference') return resolveReference(numbering, attrs.targetIds, settings).text
    if (type.name === 'citation') return resolveCitation(citable, attrs.cited, attrs.style).text
    return text ?? ''
  }
  return {
    text: lines.map((line) => writeText(line, getText)).join(LINE_END),
    html: lines.map((line) => writeHtml(line, getText)).join(''),
  }
}

/**
 * 글의 끝에 빈 줄 하나, 제목, 참고문헌 목록을 문헌마다 한 문단씩 더한다. 순서와 모양은 패널과 같다.
 * 목록에 들어갈 문헌이 없으면 제목도 더하지 않는다.
 */
export function appendBibliography({ text, html }: HangulText, citable: CitableSources): HangulText {
  if (citable.listed.length === 0) return { text, html }
  const title: TextRun[] = [{ text: BIBLIOGRAPHY_TITLE, italic: false }]
  const lines = [[], title, ...citable.listed.map((source) => formatListedSource(citable, source))]
  return {
    text: [text, ...lines.map(toPlainText)].join(LINE_END),
    html: html + lines.map((runs) => writeParagraph(runs.map(writeRun).join(''))).join(''),
  }
}

function writeRun({ text, italic }: TextRun): string {
  return italic ? `<i>${escapeHtml(text)}</i>` : escapeHtml(text)
}

/** 줄을 나누고 탭, 번호, 기호를 놓는다. 한글에서 쓸 형식을 바꾸려면 여기를 고친다. */
function toLines(node: ProseMirrorNode, numbering: Numbering): Line[] {
  switch (node.type.name) {
    case 'example': {
      const [text, ...subExamples] = node.children
      const numberPrefix = `\t${getMarker(node, numbering)}\t`
      // 예문의 글이 비어 있으면 첫 하위 예문을 번호와 한 줄에 둔다.
      const sharesLine = text!.content.size === 0 && subExamples.length > 0
      return [
        ...(sharesLine ? [] : splitLines(text!, numberPrefix, SUB_EXAMPLE_INDENT)),
        ...subExamples.flatMap((subExample, index) =>
          toSubExampleLines(
            subExample,
            numbering,
            sharesLine && index === 0 ? numberPrefix : SUB_EXAMPLE_INDENT,
          ),
        ),
      ]
    }
    case 'subExample':
      return toSubExampleLines(node, numbering, SUB_EXAMPLE_INDENT)
    default:
      return splitLines(node, '', '')
  }
}

/** `before`는 기호보다 앞에 오는 것이다. */
function toSubExampleLines(node: ProseMirrorNode, numbering: Numbering, before: string): Line[] {
  return splitLines(node, `${before}${getMarker(node, numbering)} `, SUB_EXAMPLE_INDENT)
}

/** 줄바꿈에서 줄을 나눈다. 첫 줄은 `first`로, 둘째 줄부터는 `rest`로 시작한다. */
function splitLines(block: ProseMirrorNode, first: string, rest: string): Line[] {
  const contents: ProseMirrorNode[][] = [[]]
  for (const child of block.children) {
    if (child.type.name === 'hardBreak') contents.push([])
    else contents.at(-1)!.push(child)
  }
  return contents.map((content, index) => ({
    prefix: index === 0 ? first : rest,
    content,
  }))
}

/** 번호나 기호 */
function getMarker(node: ProseMirrorNode, numbering: Numbering): string {
  return numbering.get(node.attrs.id)?.displayText ?? ''
}

/** 줄 안의 글, 참조, 인용을 화면에 보이는 글자로 읽는다. */
type GetText = (node: ProseMirrorNode) => string

function writeText({ prefix, content }: Line, getText: GetText): string {
  return prefix + content.map(getText).join('')
}

function writeHtml({ prefix, content }: Line, getText: GetText): string {
  const inline = content.map((node) => {
    let html = escapeHtml(getText(node))
    if (node.marks.some(({ type }) => type.name === 'underline')) html = `<u>${html}</u>`
    if (node.marks.some(({ type }) => type.name === 'bold')) html = `<b>${html}</b>`
    return html
  })
  return writeParagraph(escapeHtml(prefix) + inline.join(''))
}

/** HTML은 탭과 이어진 공백을 하나로 합치고 빈 문단을 없애므로, 그대로 남게 한다. */
function writeParagraph(html: string): string {
  return `<p style="white-space: pre-wrap">${html || '<br>'}</p>`
}

function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}
