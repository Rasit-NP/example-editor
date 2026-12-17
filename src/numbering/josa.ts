/**
 * 참조를 읽었을 때 마지막 음절의 받침.
 * `rieul`은 받침이 ㄹ이고, `other`는 ㄹ이 아닌 받침이 있다.
 */
export type FinalSound = 'none' | 'rieul' | 'other'

/** 조사를 고칠 자리. `from`부터 `to` 앞까지를 `text`로 바꾼다. */
export interface JosaEdit {
  from: number
  to: number
  text: string
}

/** 일의 자리 숫자의 한자어 읽기: 영 일 이 삼 사 오 육 칠 팔 구 */
const DIGIT_SOUNDS: readonly FinalSound[] = [
  'other',
  'rieul',
  'none',
  'other',
  'none',
  'none',
  'other',
  'rieul',
  'rieul',
  'none',
]

/** 아래 자리가 모두 0일 때 읽는 자리 이름: 십 백 천 만 … 억 … 조 … */
const PLACE_SOUNDS: readonly FinalSound[] = [
  ...(['other', 'other', 'other'] as const),
  ...(['other', 'other', 'other', 'other'] as const),
  ...(['other', 'other', 'other', 'other'] as const),
  ...(['none', 'none', 'none', 'none'] as const),
]

/** 자음 기호의 이름: 기역 니은 디귿 리을 … 쌍기역 … */
const CONSONANT_SOUNDS: Readonly<Record<string, FinalSound>> = {
  ...Object.fromEntries([...'ㄱㄲㄴㄷㄸㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'].map((letter) => [letter, 'other'])),
  ㄹ: 'rieul',
}

/** 로마자의 영어 이름: 에이 비 씨 … 엘 엠 엔 … 아르 … 제트 */
const ROMAN_SOUNDS: Readonly<Record<string, FinalSound>> = {
  ...Object.fromEntries([...'abcdefghijklmnopqrstuvwxyz'].map((letter) => [letter, 'none'])),
  l: 'rieul',
  m: 'other',
  n: 'other',
}

const FIRST_SYLLABLE = 0xac00
const LAST_SYLLABLE = 0xd7a3
/** 한글 음절의 종성 자리 수(없음 포함)와 ㄹ 종성의 순번 */
const FINAL_COUNT = 28
const RIEUL_FINAL = 8

/**
 * 화면에 보이는 참조 글자를 읽었을 때 마지막 음절의 받침을 구한다.
 * 문장부호와 공백은 건너뛴다. 읽을 수 없는 글자로 끝나거나 읽을 글자가 없으면 null이다.
 */
export function readFinalSound(text: string): FinalSound | null {
  const chars = [...text]
  let end = chars.length
  while (end > 0 && /[\p{P}\p{S}\p{Z}\s]/u.test(chars[end - 1]!)) end--
  if (end === 0) return null

  const last = chars[end - 1]!
  if (/[0-9]/.test(last)) {
    let start = end - 1
    while (start > 0 && /[0-9]/.test(chars[start - 1]!)) start--
    return readNumber(chars.slice(start, end).join(''))
  }

  const code = last.codePointAt(0)!
  if (code >= FIRST_SYLLABLE && code <= LAST_SYLLABLE) {
    const final = (code - FIRST_SYLLABLE) % FINAL_COUNT
    return final === 0 ? 'none' : final === RIEUL_FINAL ? 'rieul' : 'other'
  }
  return CONSONANT_SOUNDS[last] ?? ROMAN_SOUNDS[last.toLowerCase()] ?? null
}

/** 숫자를 한자어로 읽었을 때 마지막 음절의 받침. 0이 아닌 가장 낮은 자리로 정해진다. */
function readNumber(digits: string): FinalSound | null {
  for (let place = 0; place < digits.length; place++) {
    const digit = Number(digits[digits.length - 1 - place])
    if (digit === 0) continue
    return place === 0 ? DIGIT_SOUNDS[digit]! : (PLACE_SOUNDS[place - 1] ?? null)
  }
  // 영
  return 'other'
}

/**
 * 받침이 있을 때와 없을 때의 조사. 받침이 ㄹ일 때는 `rieul`이 있으면 그것을 쓴다.
 * `isStandalone`이면 뒤에 글자가 더 붙지 않을 때(공백, 문장부호, 끝)만 그 조사로 본다.
 */
interface JosaPair {
  final: string
  open: string
  rieul?: string
  isStandalone?: boolean
}

/**
 * 받침이 있을 때만 '이'가 붙는 조사와 서술격 조사 '이다'의 활용 (D-61).
 * 받침이 없으면 '이'가 빠진다. 예: `(3)이면` ↔ `(2)면`
 */
const I_JOSA = [
  ...['나', '나마', '며', '고', '다', '든', '든지', '랑', '란', '라고', '라는', '라며', '라면'],
  ...['라서', '라도', '라든지', '라야', '면', '지만', '므로', '니까', '야', '냐', '자'],
  ...['거나', '든가', '라든가', '더라도', '던', '니', '기'],
]

/**
 * '이' 계열 가운데 뒤에 글자가 더 붙지 않을 때만 맞추는 것.
 * `(2)라벨`이 `(3)이라벨`로 바뀌지 않게 한다.
 */
const STANDALONE_I_JOSA = ['라']

/** 받침이 없으면 '이'와 뒤의 모음이 줄어드는 것. 예: `(3)이었다` ↔ `(2)였다` */
const CONTRACTED_I_JOSA: readonly (readonly [final: string, open: string])[] = [
  ['이어서', '여서'],
  ['이어도', '여도'],
  ['이어야', '여야'],
  ['이었', '였'],
  ['이에요', '예요'],
]

const JOSA_PAIRS: readonly JosaPair[] = [
  { final: '은', open: '는' },
  // 주격 조사는 뒤에 글자가 붙으면 보지 않는다. 목록에 없는 '이…'가 '가…'로 바뀌지 않게 한다.
  { final: '이', open: '가', isStandalone: true },
  { final: '을', open: '를' },
  { final: '과', open: '와' },
  { final: '으로', open: '로', rieul: '로' },
  ...I_JOSA.map((josa) => ({ final: `이${josa}`, open: josa })),
  ...STANDALONE_I_JOSA.map((josa) => ({ final: `이${josa}`, open: josa, isStandalone: true })),
  ...CONTRACTED_I_JOSA.map(([final, open]) => ({ final, open })),
]

/**
 * 맞추는 조사를 사람이 읽는 짝으로 적은 목록. 도움말에 보여 준다.
 * 받침이 있을 때 앞에 한 글자만 더 붙으면 `(이)나`, `(으)로`처럼, 아니면 `은/는`처럼 적는다.
 */
export const JOSA_LABELS: readonly string[] = JOSA_PAIRS.map(({ final, open }) =>
  final.length === open.length + 1 && final.endsWith(open)
    ? `(${final[0]})${open}`
    : `${final}/${open}`,
)

/** 글이 어느 조사로 시작하는지 찾기 위한 목록. 긴 것부터 맞춰 본다. 예: `이다`는 `이`보다 먼저 */
const JOSA_FORMS: readonly { form: string; pair: JosaPair }[] = JOSA_PAIRS.flatMap((pair) => [
  { form: pair.final, pair },
  { form: pair.open, pair },
]).sort((a, b) => b.form.length - a.form.length)

/**
 * 참조 바로 뒤에 붙은 글 `following`이 조사로 시작하면, 받침에 맞는 조사로 고칠 자리를 알려 준다.
 * 바꾸는 글자만 고치도록 가장 짧은 자리를 준다. 고칠 것이 없으면 null이다.
 * 주격 조사 이/가와 (이)라 말고는 조사 뒤에 글자가 더 붙어 있어도 맞춘다.
 * 그래서 우연히 조사와 같은 글자로 시작하는 낱말도 고쳐진다.
 */
export function fixJosa(following: string, sound: FinalSound): JosaEdit | null {
  const found = JOSA_FORMS.find(
    ({ form, pair }) =>
      following.startsWith(form) && (!pair.isStandalone || isBoundary(following.slice(form.length))),
  )
  if (!found) return null

  const { form, pair } = found
  const wanted =
    sound === 'none' ? pair.open : sound === 'rieul' ? (pair.rieul ?? pair.final) : pair.final
  if (wanted === form) return null

  let start = 0
  while (start < form.length && start < wanted.length && form[start] === wanted[start]) start++
  let end = 0
  while (
    end < form.length - start &&
    end < wanted.length - start &&
    form[form.length - 1 - end] === wanted[wanted.length - 1 - end]
  ) {
    end++
  }
  return { from: start, to: form.length - end, text: wanted.slice(start, wanted.length - end) }
}

/** 조사 뒤가 비었거나 공백이나 문장부호로 시작하는지 */
function isBoundary(rest: string): boolean {
  return rest === '' || /^[\p{P}\p{S}\p{Z}\s]/u.test(rest)
}
