import type { TextRun } from './format'
import { getFieldName, SOURCE_TYPES, type SourceField, type SourceType } from './source'

/** 칸마다 목록에 보일 글자. 비운 칸은 없다. */
export type FieldTexts = Partial<Record<SourceField, string>>

/** 틀을 쓸 수 없는 까닭 */
export type TemplateProblem =
  /** 중괄호의 짝이 맞지 않는다. */
  | { kind: 'brace' }
  /** 그 종류에 없는 칸을 썼다. `name`은 중괄호 안에 쓴 글이다. */
  | { kind: 'unknown'; name: string }
  /** 꼭 있어야 하는 칸이 없다. */
  | { kind: 'missing'; name: string }

/** 종류마다의 기본 틀. `{칸}`은 칸의 값으로 바뀌고, `*`로 감싼 것은 기울임꼴이다. */
export const DEFAULT_TEMPLATES: Readonly<Record<SourceType, string>> = {
  book: '{저자}({연도}), 『{제목}』, {출판사}.',
  article: '{저자}({연도}), 「{제목}」, 『{학술지}』 {권과 호}, {학회}, {쪽}.',
  thesis: '{저자}({연도}), 『{제목}』, {대학교} {학위}.',
  chapter: '{저자}({연도}), 「{글 제목}」, {엮은이} 편, 『{책 제목}』, {출판사}, {쪽}.',
  translation: '{저자}({연도}), {옮긴이} 역, 『{제목}』, {출판사}.',
  database: '{저자(기관)}({연도}), 『{제목}』, {주소} (검색일: {검색일}).',
  foreignBook: '{저자}. ({연도}), *{제목}*, {출판지}: {출판사}.',
  foreignArticle: '{저자}. ({연도}), {제목}. *{학술지}* {권과 호}, {쪽}.',
  foreignThesis: '{저자}. ({연도}), *{제목}*, {학위}, {대학교}.',
  foreignChapter:
    '{저자}. ({연도}), {글 제목}. In {엮은이}, *{책 제목}*, {쪽}, {출판지}: {출판사}.',
}

/** 틀에 꼭 있어야 하는 칸. 없으면 어느 문헌인지 알 수 없다. */
const NEEDED_FIELDS: readonly SourceField[] = ['authors', 'title']

/** 종류에 따라 이름이 달라지는 칸도 짧은 이름으로 쓸 수 있다. 예: `{글 제목}` 대신 `{제목}` */
const SHORT_NAMES: Readonly<Record<string, SourceField>> = { 저자: 'authors', 제목: 'title' }

const FIELD = /\{([^{}]*)\}/g

/** 틀에서 부르는 이름의 칸. 그 종류에 없으면 undefined다. 띄어쓰기는 가리지 않는다. */
function findField(type: SourceType, name: string): SourceField | undefined {
  const normalize = (text: string) => text.replace(/\s/g, '').normalize('NFC')
  const wanted = normalize(name)
  const { fields } = SOURCE_TYPES[type]
  return (
    fields.find((field) => normalize(getFieldName(type, field)) === wanted) ?? SHORT_NAMES[wanted]
  )
}

/** 그 종류의 틀로 쓸 수 없으면 까닭을 알려 준다. 쓸 수 있으면 null이다. */
export function findTemplateProblem(type: SourceType, template: string): TemplateProblem | null {
  if (/[{}]/.test(template.replace(FIELD, ''))) return { kind: 'brace' }
  const names = [...template.matchAll(FIELD)].map(([, name = '']) => name)
  const unknown = names.find((name) => !findField(type, name))
  if (unknown !== undefined) return { kind: 'unknown', name: unknown }
  const used = names.map((name) => findField(type, name))
  const missing = NEEDED_FIELDS.find((field) => !used.includes(field))
  return missing ? { kind: 'missing', name: getFieldName(type, missing) } : null
}

/**
 * 틀의 칸을 값으로 바꾼다. 비운 칸은 앞뒤의 부호, 괄호, 말과 함께 빠진다 (SPEC F17).
 * 값은 틀로 읽지 않으므로 값에 든 `*`나 `{`는 그대로 보인다.
 */
export function applyTemplate(type: SourceType, template: string, texts: FieldTexts): TextRun[] {
  const tokens = tokenize(type, template.trim())
  return new Writer(texts).write(parseSequence(tokens, 0, tokens.length))
}

/** 틀에 쓴 글자 하나. `isFixed`는 칸이 없는 괄호 안의 글자라서 부호로 나누지 않는다. */
interface Char {
  text: string
  italic: boolean
  isFixed?: boolean
}

interface FieldToken {
  field: SourceField
  italic: boolean
}

type Token = Char | FieldToken

/** 비우면 함께 빠지는 단위: 칸 하나이거나, 칸이 든 괄호 */
type Unit = FieldToken | { open: Char; close: Char; content: Sequence }

/** `literals[i]`는 `units[i]`의 앞, 마지막 것은 마지막 단위의 뒤에 쓴 글자다. */
interface Sequence {
  units: Unit[]
  literals: Char[][]
}

/** 짝을 이루는 괄호와 따옴표 */
const BRACKETS: Readonly<Record<string, string>> = {
  '(': ')',
  '[': ']',
  '<': '>',
  '「': '」',
  '『': '』',
  '〈': '〉',
  '《': '》',
  '“': '”',
  '‘': '’',
  '"': '"',
}

function tokenize(type: SourceType, template: string): Token[] {
  const parts = template.match(/\{[^{}]*\}|[^]/gu) ?? []
  // 짝이 없는 마지막 별표는 그대로 보인다.
  const stars = parts.filter((part) => part === '*').length
  const tokens: Token[] = []
  let seen = 0
  let italic = false
  for (const part of parts) {
    if (part === '*' && ++seen <= stars - (stars % 2)) {
      italic = !italic
      continue
    }
    const field = part.length > 1 ? findField(type, part.slice(1, -1)) : undefined
    if (field) tokens.push({ field, italic })
    else tokens.push(...[...part].map((text) => ({ text: /\s/.test(text) ? ' ' : text, italic })))
  }
  return tokens
}

function parseSequence(tokens: readonly Token[], from: number, to: number): Sequence {
  const units: Unit[] = []
  const literals: Char[][] = [[]]
  const addUnit = (unit: Unit) => {
    units.push(unit)
    literals.push([])
  }
  for (let index = from; index < to; index++) {
    const token = tokens[index]!
    if ('field' in token) {
      addUnit(token)
      continue
    }
    const end = findClose(tokens, index, to)
    if (end < 0) {
      literals.at(-1)!.push(token)
      continue
    }
    const inside = tokens.slice(index, end + 1)
    if (inside.some((one) => 'field' in one)) {
      const content = parseSequence(tokens, index + 1, end)
      addUnit({ open: token, close: tokens[end] as Char, content })
    } else {
      literals.at(-1)!.push(...(inside as Char[]).map((char) => ({ ...char, isFixed: true })))
    }
    index = end
  }
  return { units, literals }
}

/** `index`에서 여는 괄호의 짝이 있는 자리. 여는 괄호가 아니거나 짝이 없으면 -1이다. */
function findClose(tokens: readonly Token[], index: number, to: number): number {
  const read = (at: number) => {
    const token = tokens[at]!
    return 'text' in token ? token.text : ''
  }
  const open = read(index)
  const close = BRACKETS[open]
  if (!close) return -1
  let depth = 0
  for (let at = index + 1; at < to; at++) {
    if (read(at) === close && depth-- === 0) return at
    if (read(at) === open) depth++
  }
  return -1
}

/** 칸과 칸을 나누는 부호 */
const MARK = '.,;:·&/|~+=\\-–—、。，；：'
const SEPARATOR = new RegExp(`^(?:\\s*[${MARK}])+\\s*`)
const ATTACHED = new RegExp(`^[^\\s${MARK}]*`)
/** 쉼표 앞까지의 말. 예: ` 편, `, ` trans., ` */
const BEFORE_COMMA = /^[^,;]+?(?=\s*[,;])/
/** 앞의 칸을 꾸미는 우리말. 쌍점이 붙은 말(`검색일: `)은 뒤의 칸을 꾸민다. */
const KOREAN_WORD = new RegExp(`^[가-힣ㄱ-ㅎ一-鿿][^\\s${MARK}]*(?=[\\s.])`)

/**
 * 두 칸 사이에 쓴 글자를 앞 칸에 딸린 것, 나누는 부호, 뒤 칸에 딸린 것으로 나눈다.
 * 예: ` 편, 제`는 ` 편`과 `, `와 `제`다.
 */
function splitBetween(chars: Char[]): { after: Char[]; joiner: Char[]; before: Char[] } {
  const text = toMask(chars)
  let end = 0
  for (;;) {
    end += ATTACHED.exec(text.slice(end))![0].length
    const rest = text.slice(end)
    const separator = SEPARATOR.exec(rest)?.[0]
    const space = /^\s*/.exec(rest)![0].length
    const word = rest.slice(space)
    const modifier = separator ? undefined : (BEFORE_COMMA.exec(word) ?? KOREAN_WORD.exec(word))?.[0]
    if (modifier) {
      end += space + modifier.length
      continue
    }
    const start = end + (separator?.length ?? space)
    return { after: chars.slice(0, end), joiner: chars.slice(end, start), before: chars.slice(start) }
  }
}

/** 마지막 칸의 뒤에 쓴 글자를 그 칸에 딸린 것과 끝의 부호로 나눈다. */
function splitEnd(chars: Char[]): { after: Char[]; ending: Char[] } {
  const text = toMask(chars)
  const index = text.search(new RegExp(`\\s*[${MARK}]`))
  const end = index < 0 ? text.length : index
  return { after: chars.slice(0, end), ending: chars.slice(end) }
}

/** 나누는 부호를 찾을 글. 괄호 안의 글자는 우리말 한 덩어리로 본다. */
function toMask(chars: readonly Char[]): string {
  return chars.map(({ text, isFixed }) => (isFixed ? '가' : text)).join('')
}

/** 나누는 힘. 사이의 칸이 비면 남은 부호 가운데 가장 센 것 하나만 쓴다. */
function getStrength(joiner: readonly Char[]): number {
  const text = toMask(joiner)
  if (/[.。]/.test(text)) return 4
  if (/[,;、，；]/.test(text)) return 3
  if (text.trim() !== '') return 2
  return text === '' ? 0 : 1
}

/** 뒤에 마침표를 더 붙이지 않는 글자 */
const SENTENCE_END = /[.?!]$/

/** 단위들을 차례로 쓴다. */
class Writer {
  private runs: TextRun[] = []
  /**
   * `"제목,"`처럼 닫는 따옴표 안에서 끝난 부호의 자리. 바로 뒤에 부호가 또 오면 겹치지 않게 하나만 쓴다.
   * 문장이 이미 끝나서 부호를 쓰지 않았으면 -1이다.
   */
  private quotedMark: number | null = null

  constructor(private readonly texts: FieldTexts) {}

  write(sequence: Sequence): TextRun[] {
    this.writeSequence(sequence)
    return mergeRuns(this.runs)
  }

  /** 남은 칸이 없으면 아무것도 쓰지 않는다. 끝에 부호를 썼는지는 `quotedMark`를 정하는 데 쓴다. */
  private writeSequence({ units, literals }: Sequence): Char[] {
    const { after: lastAfter, ending } = splitEnd(literals.at(-1)!)
    /** 앞에 쓴 것과 다음에 쓸 것 사이에 있던 부호 */
    let joiners: Char[][] = []
    let hasWritten = false
    /** 엮은이나 책 제목이 비어 있어서 둘 가운데 다음 것의 앞에 쓸 `In ` */
    let bookWord: Char[] = []
    units.forEach((unit, index) => {
      const between = index === 0 ? null : splitBetween(literals[index]!)
      const before = between ? between.before : literals[0]!
      if (between) joiners.push(between.joiner)
      const prefix = isBookPart(unit) ? [...bookWord, ...before] : before
      if (!this.isFilled(unit)) {
        bookWord = isBookPart(unit) && /^in(?![a-z])/i.test(toMask(prefix)) ? prefix : []
        return
      }
      bookWord = []
      if (hasWritten) this.writeJoiner(chooseJoiner(joiners, unit))
      joiners = []
      hasWritten = true
      this.push(prefix)
      this.writeUnit(unit)
      this.push(
        index === units.length - 1 ? lastAfter : splitBetween(literals[index + 1]!).after,
      )
    })
    if (hasWritten) this.writeJoiner(ending)
    return ending
  }

  private writeUnit(unit: Unit) {
    if ('field' in unit) {
      this.push([{ text: this.texts[unit.field]!, italic: unit.italic }])
      return
    }
    this.push([unit.open])
    const count = this.runs.length
    const ending = this.writeSequence(unit.content)
    const isMarked = ending.length === 1 && /[.,;:]/.test(ending[0]!.text)
    const last = this.runs.length - 1
    const isWritten = last >= count && this.runs[last] === ending[0]
    this.push([unit.close])
    if (isMarked) this.quotedMark = isWritten ? last : -1
  }

  private isFilled(unit: Unit): boolean {
    if ('field' in unit) return Boolean(this.texts[unit.field])
    return unit.content.units.some((one) => this.isFilled(one))
  }

  private writeJoiner(joiner: readonly Char[]) {
    const [first, ...rest] = joiner
    if (!first) return
    const { quotedMark } = this
    if (quotedMark !== null && /[.,;:]/.test(first.text)) {
      if (first.text === '.' && quotedMark >= 0) this.runs[quotedMark]!.text = '.'
      this.push(rest)
    } else {
      const isEnded = first.text === '.' && SENTENCE_END.test(this.runs.at(-1)?.text ?? '')
      this.push(isEnded ? rest : joiner)
    }
  }

  private push(runs: readonly TextRun[]) {
    if (runs.length === 0) return
    this.quotedMark = null
    this.runs.push(...runs)
  }
}

/** 엮은이와 책 제목은 함께 책 한 권을 가리킨다. 앞의 `In`은 둘 가운데 하나라도 있으면 남는다. */
function isBookPart(unit: Unit): boolean {
  if ('field' in unit) return unit.field === 'editors' || unit.field === 'bookTitle'
  return unit.content.units.some(isBookPart)
}

/** 빈 칸이 빠진 자리에 쓸 부호 하나를 고른다. */
function chooseJoiner(joiners: readonly Char[][], next: Unit): Char[] {
  const last = joiners.at(-1) ?? []
  // `주소 (검색일: …)`처럼 둥근 괄호나 대괄호는 앞의 것에 딸린 설명이라, 앞에 무엇이 남든 똑같이 띄운다.
  const isRemark = 'open' in next && ['(', '['].includes(next.open.text)
  if (isRemark && getStrength(last) < 2) return last
  return joiners.reduce((best, one) => (getStrength(one) > getStrength(best) ? one : best), [])
}

function mergeRuns(runs: readonly TextRun[]): TextRun[] {
  const merged: TextRun[] = []
  for (const { text, italic } of runs) {
    const last = merged.at(-1)
    if (last?.italic === italic) last.text += text
    else merged.push({ text, italic })
  }
  return merged
}
