import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { resolveReference, type Numbering } from '../numbering/numbering'

/** 번호, 기호, 참조가 글자로 확정된 글. 두 형식의 글자와 줄은 같다. */
export interface HangulText {
  text: string
  html: string
}

/** 일반 텍스트의 줄바꿈. Windows의 다른 프로그램이 줄을 알아보는 글자이고, 브라우저가 바꿔 주지 않는다. */
const LINE_END = '\r\n'

/** 한글에 들어갈 한 줄 */
interface Line {
  /** 글보다 앞에 오는 번호와 기호. 자리만 비워 둘 때는 빈 글자다. 하나마다 뒤에 탭이 붙는다. */
  markers: readonly string[]
  content: readonly ProseMirrorNode[]
}

/**
 * 본문, 예문, 예문의 글, 하위 예문을 한글에 붙일 글로 바꾼다.
 * 번호는 다시 매기지 않고 문서 전체에서 매긴 `numbering`을 쓰므로 문서의 일부만 주어도 된다.
 */
export function toHangulText(nodes: readonly ProseMirrorNode[], numbering: Numbering): HangulText {
  const lines = nodes.flatMap((node) => toLines(node, numbering))
  return {
    text: lines.map((line) => writeText(line, numbering)).join(LINE_END),
    html: lines.map((line) => writeHtml(line, numbering)).join(''),
  }
}

/** 줄을 나누고 번호와 기호를 놓을 자리를 정한다. 한글에서 쓸 형식을 바꾸려면 여기를 고친다. */
function toLines(node: ProseMirrorNode, numbering: Numbering): Line[] {
  const marker = numbering.get(node.attrs.id)?.displayText ?? ''
  switch (node.type.name) {
    case 'example': {
      const [text, ...subExamples] = node.children
      const lines = subExamples.flatMap((subExample) => toLines(subExample, numbering))
      const [first, ...rest] = lines
      // 예문의 글이 비어 있으면 첫 하위 예문을 번호와 한 줄에 둔다.
      if (first && text!.content.size === 0) {
        return [{ ...first, markers: [marker, ...first.markers.slice(1)] }, ...rest]
      }
      return [...splitLines(text!, [marker]), ...lines]
    }
    case 'subExample':
      return splitLines(node, ['', marker])
    default:
      return splitLines(node, [])
  }
}

/** 줄바꿈에서 줄을 나눈다. 둘째 줄부터는 번호와 기호의 자리를 비워 글이 시작하는 자리를 맞춘다. */
function splitLines(block: ProseMirrorNode, markers: readonly string[]): Line[] {
  const contents: ProseMirrorNode[][] = [[]]
  for (const child of block.children) {
    if (child.type.name === 'hardBreak') contents.push([])
    else contents.at(-1)!.push(child)
  }
  return contents.map((content, index) => ({
    markers: index === 0 ? markers : markers.map(() => ''),
    content,
  }))
}

function writeText({ markers, content }: Line, numbering: Numbering): string {
  return writeMarkers(markers) + content.map((node) => getText(node, numbering)).join('')
}

function writeHtml({ markers, content }: Line, numbering: Numbering): string {
  const inline = content.map((node) => {
    let html = escapeHtml(getText(node, numbering))
    if (node.marks.some(({ type }) => type.name === 'underline')) html = `<u>${html}</u>`
    if (node.marks.some(({ type }) => type.name === 'bold')) html = `<b>${html}</b>`
    return html
  })
  const html = escapeHtml(writeMarkers(markers)) + inline.join('')
  // HTML은 탭과 이어진 공백을 하나로 합치고 빈 문단을 없애므로, 그대로 남게 한다.
  return `<p style="white-space: pre-wrap">${html || '<br>'}</p>`
}

function writeMarkers(markers: readonly string[]): string {
  return markers.map((marker) => `${marker}\t`).join('')
}

function getText(node: ProseMirrorNode, numbering: Numbering): string {
  if (node.type.name === 'reference') return resolveReference(numbering, node.attrs.targetId).text
  return node.text ?? ''
}

function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}
