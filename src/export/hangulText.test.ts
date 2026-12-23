import { afterEach, describe, expect, it } from 'vitest'
import { getCitableSources } from '../editor/citationDisplay'
import {
  getNumbering,
  getNumberingSettings,
  setNumberingSettings,
} from '../editor/exampleNumbering'
import { TestEditor } from '../editor/testEditor'
import { DEFAULT_NUMBERING_SETTINGS } from '../numbering/numbering'
import { toHangulText } from './hangulText'

let test: TestEditor

function open(...lines: string[]) {
  test = new TestEditor(...lines)
}

/** 문서 전체를 바꾼다. */
function convert() {
  const { state } = test.editor
  return toHangulText(
    state.doc.children,
    getNumbering(state),
    getNumberingSettings(state),
    getCitableSources(state),
  )
}

/** HTML을 화면에 그렸을 때의 문단. 빈 문단은 줄바꿈 하나로 높이를 지킨다. */
function paragraphs(html: string): string[] {
  const { body } = new DOMParser().parseFromString(html, 'text/html')
  return [...body.children].map((element) => {
    expect(element.tagName).toBe('P')
    return element.textContent
  })
}

afterEach(() => test.destroy())

describe('일반 텍스트', () => {
  it('예문은 한 탭, 하위 예문은 두 탭 들여 쓰고 번호 뒤는 탭, 기호 뒤는 공백으로 띄운다', () => {
    open(
      '본문에서 [(1나)]는 …|',
      '(1) ',
      '가. 철수가 밥을 먹었다.',
      '나. 밥이 철수에게 먹혔다.',
      '(2) 피동문의 예',
      '가. 밥이 먹혔다.',
      '(3) 영희가 책을 읽었다.',
    )
    expect(convert().text).toBe(
      [
        '본문에서 (1나)는 …',
        '\t(1)\t가. 철수가 밥을 먹었다.',
        '\t\t나. 밥이 철수에게 먹혔다.',
        '\t(2)\t피동문의 예',
        '\t\t가. 밥이 먹혔다.',
        '\t(3)\t영희가 책을 읽었다.',
      ].join('\r\n'),
    )
  })

  it('예문과 하위 예문 안에서 바꾼 줄은 탭 두 개로 시작한다', () => {
    open('(1) 하나/둘', '가. 셋/넷//다섯', '(2) ', '가. 여섯/일곱|')
    expect(convert().text).toBe(
      [
        '\t(1)\t하나',
        '\t\t둘',
        '\t\t가. 셋',
        '\t\t넷',
        '\t\t',
        '\t\t다섯',
        '\t(2)\t가. 여섯',
        '\t\t일곱',
      ].join('\r\n'),
    )
  })

  it('빈 문단은 빈 줄로, 글이 없는 예문과 하위 예문은 번호와 기호만 쓴다', () => {
    open('앞|', '', '(1) ', '(2) ', '가. ', '나. ', '')
    expect(convert().text).toBe('앞\r\n\r\n\t(1)\t\r\n\t(2)\t가. \r\n\t\t나. \r\n')
  })

  it('오류 참조는 (??)로 쓴다', () => {
    open('[(9)]와 [(1)]|', '(1) [(1)]')
    expect(convert().text).toBe('(??)와 (1)\r\n\t(1)\t(1)')
  })

  it('표기 설정을 따른다', () => {
    open('[(1)], [(1나)]|', '(1) ', '가. 하나', '나. 둘')
    setNumberingSettings(test.editor, {
      ...DEFAULT_NUMBERING_SETTINGS,
      labelScheme: 'roman',
      exampleFormat: '<{n}>',
      subExampleFormat: '{s})',
      exampleReferenceFormat: '예문 {n}',
      subExampleReferenceFormat: '({n}-{s})',
    })
    const { text, html } = convert()
    expect(text).toBe('예문 1, (1-b)\r\n\t<1>\ta) 하나\r\n\t\tb) 둘')
    expect(paragraphs(html)).toEqual(text.split('\r\n'))
  })
})

describe('HTML', () => {
  it('일반 텍스트와 같은 글을 한 줄에 한 문단으로 담는다', () => {
    open('문단|', '', '(1) 하나/둘', '가. [(1)]', '(2) ', '가. 셋', '(3) ')
    const { text, html } = convert()
    expect(paragraphs(html)).toEqual(text.split('\r\n'))
  })

  it('탭과 이어진 공백이 합쳐지지 않게 하고, 빈 문단은 줄로 남긴다', () => {
    open('(1) 하나  둘|', '')
    expect(convert().html).toBe(
      '<p style="white-space: pre-wrap">\t(1)\t하나  둘</p><p style="white-space: pre-wrap"><br></p>',
    )
  })

  it('글자의 기호가 태그나 문자 참조로 읽히지 않는다', () => {
    const line = '<b>굵게</b> &lt; a & b > "c"'
    open('|')
    test.type(line)
    const { text, html } = convert()
    expect(text).toBe(line)
    expect(paragraphs(html)).toEqual([line])
  })

  it('비문 표시를 그대로 둔다', () => {
    open('(1) *철수가 **밥이|', '가. ?영희가', '나. #민수가')
    const { text, html } = convert()
    expect(text).toBe('\t(1)\t*철수가 **밥이\r\n\t\t가. ?영희가\r\n\t\t나. #민수가')
    expect(paragraphs(html)).toEqual(text.split('\r\n'))
  })

  it('굵게와 밑줄만 담고 글꼴과 크기는 정하지 않는다. 참조의 서식도 남는다', () => {
    open('(1) 앞|나[(1)]/다|뒤')
    test.editor.commands.toggleBold()
    test.editor.commands.toggleUnderline()
    const { html } = convert()
    const { body } = new DOMParser().parseFromString(html, 'text/html')
    for (const tag of ['b', 'u']) {
      const texts = [...body.querySelectorAll(tag)].map(({ textContent }) => textContent)
      expect(texts).toEqual(['나', '(1)', '다'])
    }
    expect(paragraphs(html)).toEqual(['\t(1)\t앞나(1)', '\t\t다뒤'])
    expect(html).not.toMatch(/font|size|class|data-/)
  })
})
