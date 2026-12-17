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

/** 받침이 있을 때와 없을 때의 조사. 받침이 ㄹ일 때는 `rieul`이 있으면 그것을 쓴다. */
interface JosaPair {
  final: string
  open: string
  rieul?: string
}

const JOSA_PAIRS: readonly JosaPair[] = [
  { final: '은', open: '는' },
  { final: '이', open: '가' },
  { final: '을', open: '를' },
  { final: '과', open: '와' },
  { final: '으로', open: '로', rieul: '로' },
  ...['나', '며', '고', '다', '라고', '라는', '란', '랑', '든지'].map((josa) => ({
    final: `이${josa}`,
    open: josa,
  })),
]

/** 글이 어느 조사로 시작하는지 찾기 위한 목록. 긴 것부터 맞춰 본다. 예: `이다`는 `이`보다 먼저 */
const JOSA_FORMS: readonly { form: string; pair: JosaPair }[] = JOSA_PAIRS.flatMap((pair) => [
  { form: pair.final, pair },
  { form: pair.open, pair },
]).sort((a, b) => b.form.length - a.form.length)

/**
 * 참조 바로 뒤에 붙은 글 `following`이 조사로 시작하면, 받침에 맞는 조사로 고칠 자리를 알려 준다.
 * 바꾸는 글자만 고치도록 가장 짧은 자리를 준다. 고칠 것이 없으면 null이다.
 * 조사 뒤에 글자가 더 붙어 있어도 맞춘다. 그래서 우연히 조사와 같은 글자로 시작하는 낱말도 고쳐진다.
 */
export function fixJosa(following: string, sound: FinalSound): JosaEdit | null {
  const found = JOSA_FORMS.find(({ form }) => following.startsWith(form))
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
