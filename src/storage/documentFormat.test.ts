import { describe, expect, it } from 'vitest'
import { DEFAULT_NUMBERING_SETTINGS, type NumberingSettings } from '../numbering/numbering'
import { parseDocument, serializeDocument, upgradeReferences } from './documentFormat'
import { DEFAULT_DOCUMENT_SETTINGS, type DocumentSettings } from './documentSettings'

const numbering: NumberingSettings = { ...DEFAULT_NUMBERING_SETTINGS, labelScheme: 'roman' }
const settings: DocumentSettings = { ...DEFAULT_DOCUMENT_SETTINGS, numbering }
const document = { type: 'doc', attrs: { bibliography: [] }, content: [{ type: 'paragraph' }] }

/** 제대로 된 파일에서 일부만 바꾼 글 */
function fileWith(change: object): string {
  return JSON.stringify({ ...JSON.parse(serializeDocument(document, settings)), ...change })
}

describe('문서 파일의 형식', () => {
  it('문서 내용과 설정, 형식 버전을 담고 그대로 읽는다', () => {
    const text = serializeDocument(document, settings)
    expect(JSON.parse(text)).toEqual({
      format: 'example-editor',
      version: 3,
      settings: { ...numbering, ...DEFAULT_DOCUMENT_SETTINGS.bibliography },
      document,
    })
    expect(parseDocument(text)).toEqual({ document, settings })
  })

  it('인용과 목록의 설정도 그대로 읽는다', () => {
    const bibliography = {
      citation: { ...DEFAULT_DOCUMENT_SETTINGS.bibliography.citation, sourceJoiner: '; ' },
      sourceTemplates: { book: '{저자}. {제목}.' },
    }
    const text = serializeDocument(document, { numbering, bibliography })
    expect(parseDocument(text).settings).toEqual({ numbering, bibliography })
  })

  it('인용과 목록의 설정이 없던 1.3.0의 파일은 그 항목만 기본값으로 읽는다', () => {
    expect(parseDocument(fileWith({ settings: numbering }))).toEqual({ document, settings })
  })

  it('짝이 없는 유니코드 조각도 잃지 않는다', () => {
    const broken = { type: 'text', text: '가\ud83d나' }
    const text = serializeDocument(broken, settings)
    const stored = new TextDecoder().decode(new TextEncoder().encode(text))
    expect(parseDocument(stored).document).toEqual(broken)
  })

  it.each([
    ['빈 파일', '', '비어 있습니다'],
    ['글로 읽을 수 없는 파일', null, '문서가 아니거나'],
    ['잘린 파일', serializeDocument(document, settings).slice(0, -5), '문서가 아니거나'],
    ['JSON이지만 객체가 아닌 파일', 'null', '문서가 아니거나'],
    ['다른 프로그램의 파일', '{"version":1}', '문서가 아니거나'],
    ['더 새로운 버전', fileWith({ version: 4 }), '더 새로운'],
    ['버전이 잘못된 파일', fileWith({ version: '1' }), '망가졌습니다'],
  ])('%s은 이유를 알린다', (_name, text, reason) => {
    expect(() => parseDocument(text)).toThrow(reason)
  })

  it('설정만 읽을 수 없으면 문서는 읽고 설정은 null이다', () => {
    const text = fileWith({ settings: { ...numbering, labelScheme: 'unknown' } })
    expect(parseDocument(text)).toEqual({ document, settings: null })
  })
})

describe('버전 1 파일', () => {
  /** 버전 1에서 저장한 파일. 참조는 하나만 가리키고, 설정에 묶음·범위 참조의 항목이 없다. */
  const versionOne = {
    format: 'example-editor',
    version: 1,
    settings: {
      labelScheme: 'roman',
      exampleFormat: '({n})',
      subExampleFormat: '{s}.',
      exampleReferenceFormat: '({n})',
      subExampleReferenceFormat: '({n}{s})',
    },
    document: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'reference', attrs: { targetId: 'x' }, marks: [{ type: 'bold' }] },
            { type: 'text', text: '는 ' },
            { type: 'reference', attrs: { targetId: null } },
          ],
        },
        {
          type: 'example',
          attrs: { id: 'x' },
          content: [
            { type: 'exampleText', content: [{ type: 'reference', attrs: { targetId: 'y' } }] },
            { type: 'subExample', attrs: { id: 'y' } },
          ],
        },
      ],
    },
  }

  it('참조를 여럿을 가리키는 모양으로 바꾸고, 빠진 설정은 기본값으로 읽는다', () => {
    const { document, settings } = parseDocument(JSON.stringify(versionOne))
    expect(document).toEqual({
      type: 'doc',
      attrs: { bibliography: [] },
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'reference', attrs: { targetIds: ['x'] }, marks: [{ type: 'bold' }] },
            { type: 'text', text: '는 ' },
            { type: 'reference', attrs: { targetIds: [] } },
          ],
        },
        {
          type: 'example',
          attrs: { id: 'x' },
          content: [
            { type: 'exampleText', content: [{ type: 'reference', attrs: { targetIds: ['y'] } }] },
            { type: 'subExample', attrs: { id: 'y' } },
          ],
        },
      ],
    })
    expect(settings).toEqual({
      ...DEFAULT_DOCUMENT_SETTINGS,
      numbering: {
        ...versionOne.settings,
        rangeSymbol: '~',
        listSeparator: ', ',
        pairStyle: 'list',
      },
    })
  })

  it('읽은 글을 바꾸지 않는다', () => {
    const copy = structuredClone(versionOne.document)
    upgradeReferences(copy)
    expect(copy).toEqual(versionOne.document)
  })

  it('버전 2부터는 참조를 바꾸지 않는다', () => {
    const stored = { type: 'reference', attrs: { targetId: 'x' } }
    for (const version of [2, 3]) {
      const text = JSON.stringify({
        ...JSON.parse(serializeDocument(stored, settings)),
        version,
      })
      expect(parseDocument(text).document).toEqual(stored)
    }
  })

  it('참조가 아닌 것과 이미 바뀐 것은 그대로 둔다', () => {
    const nodes = [
      { type: 'example', attrs: { id: 'x', targetId: 'y' } },
      { type: 'reference', attrs: { targetIds: ['x'] } },
      { type: 'reference', attrs: { targetId: 3 } },
      { type: 'reference' },
      'text',
      null,
    ]
    expect(upgradeReferences(nodes)).toEqual(nodes)
  })
})

describe('버전 2 파일', () => {
  const { attrs: _attrs, ...withoutBibliography } = document

  it('참고문헌이 없는 문서로 읽는다', () => {
    expect(parseDocument(fileWith({ version: 2, document: withoutBibliography }))).toEqual({
      document,
      settings,
    })
  })

  it('문서에 모르는 속성이 있으면 버리지 않고 그대로 둔다', () => {
    const unknown = { ...withoutBibliography, attrs: { memo: '메모' } }
    expect(parseDocument(fileWith({ version: 2, document: unknown })).document).toEqual(unknown)
  })
})
