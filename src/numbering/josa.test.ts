import { describe, expect, it } from 'vitest'
import { fixJosa, JOSA_LABELS, readFinalSound, type FinalSound } from './josa'

/** 참조 글자 뒤에 `following`이 붙어 있을 때 고친 결과 */
function fixed(reference: string, following: string): string {
  const sound = readFinalSound(reference)
  if (sound === null) return following
  const edit = fixJosa(following, sound)
  if (!edit) return following
  return following.slice(0, edit.from) + edit.text + following.slice(edit.to)
}

describe('readFinalSound', () => {
  it.each<[string, FinalSound]>([
    ['(1)', 'rieul'],
    ['(2)', 'none'],
    ['(3)', 'other'],
    ['(4)', 'none'],
    ['(5)', 'none'],
    ['(6)', 'other'],
    ['(7)', 'rieul'],
    ['(8)', 'rieul'],
    ['(9)', 'none'],
    ['(10)', 'other'],
    ['(11)', 'rieul'],
    ['(12)', 'none'],
    ['(20)', 'other'],
    ['(100)', 'other'],
    ['(110)', 'other'],
    ['(103)', 'other'],
    ['(105)', 'none'],
    ['(200)', 'other'],
    ['(1000)', 'other'],
    ['(2000)', 'other'],
    ['(10000)', 'other'],
  ])('숫자는 한자어로 읽는다: %s', (text, sound) => {
    expect(readFinalSound(text)).toBe(sound)
  })

  it('가나다 기호는 받침이 없다', () => {
    for (const label of ['가', '하', '거', '히', '가가']) {
      expect(readFinalSound(`(1${label})`)).toBe('none')
    }
  })

  it('자음 기호는 이름으로 읽어서 모두 받침이 있고, ㄹ만 받침이 ㄹ이다', () => {
    for (const label of [...'ㄱㄴㄷㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ']) {
      expect(readFinalSound(`(1${label})`)).toBe('other')
    }
    expect(readFinalSound('(1ㄹ)')).toBe('rieul')
  })

  it('로마자 기호는 영어 이름으로 읽어서 l, m, n만 받침이 있다', () => {
    const sounds = Object.fromEntries(
      [...'abcdefghijklmnopqrstuvwxyz'].map((letter) => [letter, readFinalSound(`(1${letter})`)]),
    )
    expect(sounds).toEqual({
      ...Object.fromEntries([...'abcdefghijkopqrstuvwxyz'].map((letter) => [letter, 'none'])),
      l: 'rieul',
      m: 'other',
      n: 'other',
    })
    expect(readFinalSound('(1M)')).toBe('other')
  })

  it('기호가 두 글자 이상이면 마지막 글자로 읽는다', () => {
    expect(readFinalSound('(1ㄹㄱ)')).toBe('other')
    expect(readFinalSound('(1ㄱㄹ)')).toBe('rieul')
    expect(readFinalSound('(1am)')).toBe('other')
    expect(readFinalSound('(1ma)')).toBe('none')
  })

  it('바꾼 형식은 문장부호와 공백을 건너뛰고 보이는 글자의 마지막 글자로 읽는다', () => {
    expect(readFinalSound('(1)가')).toBe('none')
    expect(readFinalSound('(1-ㄱ)')).toBe('other')
    expect(readFinalSound('[3]')).toBe('other')
    expect(readFinalSound('예문 2')).toBe('none')
    expect(readFinalSound('(3번)')).toBe('other')
    expect(readFinalSound('(2호) ')).toBe('none')
    expect(readFinalSound('3.')).toBe('other')
    expect(readFinalSound('〈12〉')).toBe('none')
  })

  it('숫자는 붙어 있는 숫자 전체로 읽는다', () => {
    expect(readFinalSound('1-10')).toBe('other')
    expect(readFinalSound('(1)(20)')).toBe('other')
  })

  it('읽을 수 없는 글자로 끝나거나 읽을 글자가 없으면 null이다', () => {
    expect(readFinalSound('(1α)')).toBeNull()
    expect(readFinalSound('(1漢)')).toBeNull()
    expect(readFinalSound('(??)')).toBeNull()
    expect(readFinalSound('')).toBeNull()
    expect(readFinalSound('()')).toBeNull()
  })
})

describe('JOSA_LABELS', () => {
  it('맞추는 조사를 짝으로 적는다', () => {
    expect(JOSA_LABELS.slice(0, 5)).toEqual(['은/는', '이/가', '을/를', '과/와', '(으)로'])
    expect(JOSA_LABELS).toContain('(이)나')
    expect(JOSA_LABELS).toContain('(이)거나')
    expect(JOSA_LABELS).toContain('(이)라')
    expect(JOSA_LABELS).toContain('이었/였')
    expect(new Set(JOSA_LABELS).size).toBe(JOSA_LABELS.length)
  })

  it('적은 짝은 모두 실제로 맞춘다', () => {
    for (const label of JOSA_LABELS) {
      const [final, open] = label.startsWith('(')
        ? [label.slice(1, 2) + label.slice(3), label.slice(3)]
        : label.split('/')
      expect(fixed('(3)', open!)).toBe(final)
      expect(fixed('(2)', final!)).toBe(open)
    }
  })
})

describe('fixJosa', () => {
  it.each([
    ['(3)', '는', '은'],
    ['(2)', '은', '는'],
    ['(3)', '가', '이'],
    ['(2)', '이', '가'],
    ['(3)', '를', '을'],
    ['(2)', '을', '를'],
    ['(3)', '와', '과'],
    ['(2)', '과', '와'],
    ['(3)', '로', '으로'],
    ['(2)', '으로', '로'],
  ])('받침에 따라 짝이 되는 조사를 고른다: %s%s → %s', (reference, josa, expected) => {
    expect(fixed(reference, josa)).toBe(expected)
  })

  it('받침이 ㄹ이면 으로 대신 로를 쓰고, 다른 조사는 받침이 있을 때와 같다', () => {
    expect(fixed('(1)', '으로')).toBe('로')
    expect(fixed('(1)', '로')).toBe('로')
    expect(fixed('(7)', '는')).toBe('은')
    expect(fixed('(8)', '가')).toBe('이')
    expect(fixed('(1l)', '를')).toBe('을')
  })

  it("'이' 계열은 받침이 있으면 '이'를 붙이고 없으면 뺀다", () => {
    const pairs = [
      ...['나', '나마', '며', '고', '다', '든', '든지', '랑', '란', '라고', '라는', '라며', '라면'],
      ...['라서', '라도', '라든지', '라야', '면', '지만', '므로', '니까', '야', '냐', '자'],
      ...['거나', '든가', '라든가', '더라도', '던', '니', '기'],
    ].map((josa) => [`이${josa}`, josa])
    for (const [withI, withoutI] of pairs) {
      expect(fixed('(3)', withoutI!)).toBe(withI)
      expect(fixed('(3)', withI!)).toBe(withI)
      expect(fixed('(2)', withI!)).toBe(withoutI)
      expect(fixed('(2)', withoutI!)).toBe(withoutI)
    }
  })

  it("받침이 없으면 '이'와 뒤의 모음이 줄어드는 것도 맞춘다", () => {
    const pairs = [
      ['이어서', '여서'],
      ['이어도', '여도'],
      ['이어야', '여야'],
      ['이었다', '였다'],
      ['이었고', '였고'],
      ['이에요', '예요'],
    ]
    for (const [withI, withoutI] of pairs) {
      expect(fixed('(2)', withI!)).toBe(withoutI)
      expect(fixed('(3)', withoutI!)).toBe(withI)
      expect(fixed('(1)', withoutI!)).toBe(withI)
    }
  })

  it("'이'로 시작하는 서술격 조사를 주격 조사로 잘못 맞추지 않는다", () => {
    expect(fixed('(2)', '이면')).toBe('면')
    expect(fixed('(2)', '이었다')).toBe('였다')
    expect(fixed('(2)', '이지만')).toBe('지만')
    expect(fixed('(2)', '이므로')).toBe('므로')
    expect(fixed('(2)', '이라서')).toBe('라서')
    expect(fixed('(2)', '이어서')).toBe('여서')
    expect(fixed('(3)', '면')).toBe('이면')
    expect(fixed('(3)', '였다')).toBe('이었다')
    expect(fixed('(3)', '지만')).toBe('이지만')
  })

  it('주격 조사 이/가는 뒤에 글자가 더 붙지 않을 때만 맞춘다', () => {
    expect(fixed('(2)', '이')).toBe('가')
    expect(fixed('(2)', '이,')).toBe('가,')
    expect(fixed('(2)', '이.')).toBe('가.')
    expect(fixed('(3)', '가')).toBe('이')
    expect(fixed('(3)', '가)')).toBe('이)')
    expect(fixed('(3)', '가장')).toBe('가장')
    expect(fixed('(3)', '가나다')).toBe('가나다')
    expect(fixed('(2)', '이웃')).toBe('이웃')
    expect(fixed('(2)', '이른')).toBe('이른')
  })

  it('(이)라는 뒤에 글자가 더 붙지 않을 때만 맞춘다', () => {
    expect(fixed('(3)', '라')).toBe('이라')
    expect(fixed('(3)', '라 부른다')).toBe('이라 부른다')
    expect(fixed('(2)', '이라')).toBe('라')
    expect(fixed('(2)', '이라,')).toBe('라,')
    expect(fixed('(2)', '라벨')).toBe('라벨')
    expect(fixed('(3)', '라벨')).toBe('라벨')
    expect(fixed('(3)', '이라벨')).toBe('이라벨')
    expect(fixed('(2)', '이라벨')).toBe('이라벨')
    // 더 긴 조사는 지금처럼 뒤가 붙어도 맞춘다.
    expect(fixed('(2)', '이라고는')).toBe('라고는')
    expect(fixed('(3)', '라는')).toBe('이라는')
  })

  it.each([
    ['(3)', '거나 (4)', '이거나 (4)'],
    ['(2)', '이거나 (4)', '거나 (4)'],
    ['(3)', '든가', '이든가'],
    ['(3)', '라든가', '이라든가'],
    ['(2)', '이라든가', '라든가'],
    ['(3)', '더라도', '이더라도'],
    ['(3)', '던 것이', '이던 것이'],
    ['(2)', '이던 것이', '던 것이'],
    ['(3)', '니 (4)', '이니 (4)'],
    ['(2)', '이니 (4)', '니 (4)'],
    ['(3)', '기 때문에', '이기 때문에'],
    ['(3)', '기에', '이기에'],
    ['(2)', '이기에', '기에'],
    ['(2)', '이니까', '니까'],
    ['(2)', '이든지', '든지'],
  ])("더한 '이' 계열도 뒤가 붙어도 맞춘다: %s%s → %s", (reference, following, expected) => {
    expect(fixed(reference, following)).toBe(expected)
  })

  it("'이' 계열은 받침이 ㄹ이어도 '이'를 붙인다", () => {
    expect(fixed('(1)', '다')).toBe('이다')
    expect(fixed('(1)', '이라고')).toBe('이라고')
  })

  it('조사 뒤에 글자가 더 붙어도 맞춘다', () => {
    expect(fixed('(2)', '으로서')).toBe('로서')
    expect(fixed('(3)', '로는')).toBe('으로는')
    expect(fixed('(2)', '이라고는')).toBe('라고는')
    expect(fixed('(3)', '다.')).toBe('이다.')
    expect(fixed('(3)', '는, 그리고')).toBe('은, 그리고')
  })

  it('맞는 조사나 조사가 아닌 글은 고치지 않는다', () => {
    for (const following of ['은', '이다', '으로', '에서', '의', '도', '처럼', '만', '', ' 는']) {
      expect(fixJosa(following, 'other')).toBeNull()
    }
    expect(fixJosa('의', 'none')).toBeNull()
  })

  it('붙은 글이 우연히 조사와 같으면 고쳐진다', () => {
    expect(fixed('(3)', '다음')).toBe('이다음')
    expect(fixed('(2)', '이다음')).toBe('다음')
    expect(fixed('(3)', '면적')).toBe('이면적')
  })

  it('바뀌는 글자만 고치도록 가장 짧은 자리를 알려 준다', () => {
    expect(fixJosa('는', 'other')).toEqual({ from: 0, to: 1, text: '은' })
    expect(fixJosa('으로서', 'none')).toEqual({ from: 0, to: 1, text: '' })
    expect(fixJosa('로', 'other')).toEqual({ from: 0, to: 0, text: '으' })
    expect(fixJosa('다', 'other')).toEqual({ from: 0, to: 0, text: '이' })
    expect(fixJosa('이란', 'none')).toEqual({ from: 0, to: 1, text: '' })
    expect(fixJosa('이었다', 'none')).toEqual({ from: 0, to: 2, text: '였' })
    expect(fixJosa('예요', 'other')).toEqual({ from: 0, to: 1, text: '이에' })
  })

  it('읽을 수 없는 참조 뒤의 글은 그대로 둔다', () => {
    expect(fixed('(??)', '는')).toBe('는')
    expect(fixed('(1α)', '는')).toBe('는')
  })
})
