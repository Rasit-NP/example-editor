import { describe, expect, it } from 'vitest'
import { getLabel, type LabelScheme } from './label'

function labels(scheme: LabelScheme, from: number, to: number): string {
  const result: string[] = []
  for (let order = from; order <= to; order++) result.push(getLabel(scheme, order))
  return result.join(' ')
}

describe('getLabel', () => {
  it('가나다는 가부터 하까지 차례로 붙는다', () => {
    expect(labels('syllable', 1, 14)).toBe('가 나 다 라 마 바 사 아 자 차 카 타 파 하')
  })

  it('가나다는 하 다음에 모음을 ㅓ, ㅗ, ㅜ, ㅡ, ㅣ로 바꾸며 이어진다', () => {
    expect(labels('syllable', 15, 28)).toBe('거 너 더 러 머 버 서 어 저 처 커 터 퍼 허')
    expect(labels('syllable', 29, 42)).toBe('고 노 도 로 모 보 소 오 조 초 코 토 포 호')
    expect(labels('syllable', 43, 56)).toBe('구 누 두 루 무 부 수 우 주 추 쿠 투 푸 후')
    expect(labels('syllable', 57, 70)).toBe('그 느 드 르 므 브 스 으 즈 츠 크 트 프 흐')
    expect(labels('syllable', 71, 84)).toBe('기 니 디 리 미 비 시 이 지 치 키 티 피 히')
  })

  it('자음은 ㄱ부터 ㅎ까지 차례로 붙는다', () => {
    expect(labels('consonant', 1, 14)).toBe('ㄱ ㄴ ㄷ ㄹ ㅁ ㅂ ㅅ ㅇ ㅈ ㅊ ㅋ ㅌ ㅍ ㅎ')
  })

  it('로마자는 a부터 z까지 차례로 붙는다', () => {
    expect(labels('roman', 1, 26)).toBe('a b c d e f g h i j k l m n o p q r s t u v w x y z')
  })

  it.each<[LabelScheme, number, string]>([
    ['syllable', 14, '하'],
    ['syllable', 15, '거'],
    ['syllable', 28, '허'],
    ['syllable', 29, '고'],
    ['syllable', 84, '히'],
    ['syllable', 85, '가가'],
    ['syllable', 86, '가나'],
    ['syllable', 84 + 84, '가히'],
    ['syllable', 84 + 84 + 1, '나가'],
    ['syllable', 84 + 84 ** 2, '히히'],
    ['syllable', 84 + 84 ** 2 + 1, '가가가'],
    ['consonant', 14, 'ㅎ'],
    ['consonant', 15, 'ㄱㄱ'],
    ['consonant', 16, 'ㄱㄴ'],
    ['consonant', 17, 'ㄱㄷ'],
    ['consonant', 28, 'ㄱㅎ'],
    ['consonant', 29, 'ㄴㄱ'],
    ['consonant', 210, 'ㅎㅎ'],
    ['consonant', 211, 'ㄱㄱㄱ'],
    ['roman', 26, 'z'],
    ['roman', 27, 'aa'],
    ['roman', 28, 'ab'],
    ['roman', 52, 'az'],
    ['roman', 53, 'ba'],
    ['roman', 702, 'zz'],
    ['roman', 703, 'aaa'],
  ])('%s 체계의 %i번째 기호는 %s이다', (scheme, order, expected) => {
    expect(getLabel(scheme, order)).toBe(expected)
  })

  it.each([0, -1, 1.5, Number.NaN])('순서가 1 이상의 정수가 아니면 거부한다 (%d)', (order) => {
    expect(() => getLabel('syllable', order)).toThrow(RangeError)
  })
})
