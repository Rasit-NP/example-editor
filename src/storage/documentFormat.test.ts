import { describe, expect, it } from 'vitest'
import { DEFAULT_NUMBERING_SETTINGS, type NumberingSettings } from '../numbering/numbering'
import { parseDocument, serializeDocument } from './documentFormat'

const settings: NumberingSettings = { ...DEFAULT_NUMBERING_SETTINGS, labelScheme: 'roman' }
const document = { type: 'doc', content: [{ type: 'paragraph' }] }

/** 제대로 된 파일에서 일부만 바꾼 글 */
function fileWith(change: object): string {
  return JSON.stringify({ ...JSON.parse(serializeDocument(document, settings)), ...change })
}

describe('문서 파일의 형식', () => {
  it('문서 내용과 설정, 형식 버전을 담고 그대로 읽는다', () => {
    const text = serializeDocument(document, settings)
    expect(JSON.parse(text)).toEqual({ format: 'example-editor', version: 1, settings, document })
    expect(parseDocument(text)).toEqual({ document, settings })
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
    ['더 새로운 버전', fileWith({ version: 2 }), '더 새로운'],
    ['버전이 잘못된 파일', fileWith({ version: '1' }), '망가졌습니다'],
  ])('%s은 이유를 알린다', (_name, text, reason) => {
    expect(() => parseDocument(text)).toThrow(reason)
  })

  it('설정만 읽을 수 없으면 문서는 읽고 설정은 null이다', () => {
    const text = fileWith({ settings: { ...settings, labelScheme: 'unknown' } })
    expect(parseDocument(text)).toEqual({ document, settings: null })
  })
})
