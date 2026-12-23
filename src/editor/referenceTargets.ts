import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import type { EditorState } from '@tiptap/pm/state'
import { resolveCitation } from '../bibliography/citation'
import { resolveReference } from '../numbering/numbering'
import { getCitableSources } from './citationDisplay'
import { isExample } from './exampleCommands'
import { getNumbering, getNumberingSettings } from './exampleNumbering'

/** 참조 목록의 한 줄. 예문이나 하위 예문 하나다. */
export interface ReferenceTarget {
  id: string
  kind: 'example' | 'subExample'
  /** 예문이나 하위 예문 자리에 보이는 번호나 기호 */
  displayText: string
  /** 고르면 참조로 보일 글자 */
  referenceText: string
  text: string
  /** 검색어와 비교할 번호. 예: `87`, `87가` */
  number: string
  /** 예문의 번호. 하위 예문이면 그것이 든 예문의 번호다. */
  exampleNumber: number
  /** 하위 예문의 기호. 예문이면 빈 글이다. */
  label: string
}

export interface FilteredTargets {
  targets: readonly ReferenceTarget[]
  /** 번호가 검색어와 정확히 같은 항목 */
  exact: ReferenceTarget | undefined
}

/** 참조할 수 있는 모든 예문과 하위 예문을 문서 순서대로 늘어놓는다. */
export function listTargets(state: EditorState): ReferenceTarget[] {
  const numbering = getNumbering(state)
  const settings = getNumberingSettings(state)
  const citable = getCitableSources(state)
  const targets: ReferenceTarget[] = []

  /** 글에 든 참조와 인용은 지금 보이는 글자로, 줄바꿈은 빈칸으로 바꾼다. */
  const readLeaf = ({ type, attrs }: ProseMirrorNode): string => {
    if (type.name === 'reference') return resolveReference(numbering, attrs.targetIds, settings).text
    if (type.name === 'citation') return resolveCitation(citable, attrs.cited, attrs.style).text
    return ' '
  }
  const add = (id: string, textblock: ProseMirrorNode) => {
    const entry = numbering.get(id)
    if (!entry) return
    const { kind, displayText, referenceText } = entry
    const label = entry.kind === 'subExample' ? entry.label : ''
    const number = `${entry.number}${label}`
    const text = textblock.textBetween(0, textblock.content.size, '', readLeaf)
    targets.push({
      id,
      kind,
      displayText,
      referenceText,
      text,
      number,
      exampleNumber: entry.number,
      label,
    })
  }

  state.doc.forEach((example) => {
    if (!isExample(example)) return
    // 첫 번째는 예문의 글이고, 나머지는 모두 하위 예문이다.
    example.forEach((part, _offset, index) => add((index === 0 ? example : part).attrs.id, part))
  })
  return targets
}

/** `pos`가 있는 블록보다 앞에 있는 가장 가까운 예문의 id */
export function findExampleBefore(doc: ProseMirrorNode, pos: number): string | undefined {
  const blocksBefore = doc.children.slice(0, doc.resolve(pos).index(0))
  return blocksBefore.reverse().find(isExample)?.attrs.id
}

/** 번호가 검색어로 시작하거나 글에 검색어가 들어 있는 항목만 남긴다. */
export function filterTargets(
  targets: readonly ReferenceTarget[],
  query: string,
): FilteredTargets {
  const text = normalize(query)
  // `(1-가)`처럼 화면에 보이는 대로 입력해도 찾게 괄호와 기호는 뺀다.
  const number = text.replace(/[\p{P}\p{S}\s]/gu, '')
  if (text === '') return { targets, exact: undefined }

  return {
    targets: targets.filter(
      (target) =>
        (number !== '' && target.number.startsWith(number)) || normalize(target.text).includes(text),
    ),
    exact: targets.find((target) => target.number === number),
  }
}

/**
 * `3~5`, `1가~다`, `1가, 나`처럼 여러 개를 가리키는 번호를 읽어서 가리키는 것의 id를 문서 순서로 돌려준다.
 * 쉼표로 여럿을 잇고, 번호 없이 쓴 기호는 앞의 예문 번호를 이어받는다. 범위는 `~`로만 쓴다.
 * 번호로 시작하고 `~`나 `,`가 들어 있을 때만 읽는다. 아니면 undefined이고, 그때는 하나를 찾는다.
 * 없는 번호나 기호, 거꾸로 된 범위처럼 넣을 수 없는 것이면 null이다.
 */
export function parseNumbers(
  targets: readonly ReferenceTarget[],
  query: string,
): readonly string[] | null | undefined {
  // `(3)~(5)`나 `(1-가)`처럼 화면에 보이는 대로 입력해도 읽게 괄호, 빈칸, 이음표는 뺀다.
  const items = normalize(query)
    .split(',')
    .map((item) => item.replace(/[\s\p{Ps}\p{Pe}.-]/gu, ''))
  const isNumbers = /^\d/.test(items[0]!) && (items.length > 1 || items[0]!.includes('~'))
  if (!isNumbers) return undefined

  const found = new Set<ReferenceTarget>()
  const findExample = (number: number) =>
    targets.find((target) => target.kind === 'example' && target.exampleNumber === number)
  const findSubExample = (number: number, label: string) =>
    targets.find(
      (target) =>
        target.kind === 'subExample' &&
        target.exampleNumber === number &&
        target.label.toLowerCase() === label,
    )
  const addRange = (first: ReferenceTarget | undefined, last: ReferenceTarget | undefined) => {
    const from = first ? targets.indexOf(first) : -1
    const to = last ? targets.indexOf(last) : -1
    if (from < 0 || to <= from) return false
    // 예문의 범위에 하위 예문은 넣지 않는다. 하위 예문의 범위는 한 예문 안이다.
    for (const target of targets.slice(from, to + 1)) {
      if (target.kind === first!.kind) found.add(target)
    }
    return true
  }

  /** 번호 없이 쓴 기호가 이어받을 예문 번호 */
  let current: number | undefined
  // 쓰는 중인 `1가,`의 빈 자리는 건너뛴다.
  for (const item of items.filter((item) => item !== '')) {
    const match = /^(\d*)([^\d~]*)(?:~(\d*)([^\d~]*))?$/.exec(item)
    if (!match) return null
    const [, firstNumber = '', firstLabel = '', lastNumber, lastLabel] = match
    const number = firstNumber === '' ? current : Number(firstNumber)
    if (number === undefined) return null
    current = number

    if (lastNumber === undefined) {
      const target = firstLabel ? findSubExample(number, firstLabel) : findExample(number)
      if (!target) return null
      found.add(target)
    } else if (firstLabel === '' && lastLabel === '') {
      if (firstNumber === '' || lastNumber === '') return null
      current = Number(lastNumber)
      if (!addRange(findExample(number), findExample(current))) return null
    } else {
      // `1가~다`나 `1가~1다`처럼 한 예문 안의 하위 예문만 범위로 쓴다.
      const isSameExample = lastNumber === '' || Number(lastNumber) === number
      if (!firstLabel || !lastLabel || !isSameExample) return null
      if (!addRange(findSubExample(number, firstLabel), findSubExample(number, lastLabel))) {
        return null
      }
    }
  }
  return targets.filter((target) => found.has(target)).map(({ id }) => id)
}

/**
 * 가리키는 것을 `parseNumbers`가 읽을 수 있는 번호로 적는다. 목록에서 여러 개를 고르면 검색 칸에 보여 준다.
 * 셋 이상 이어지면 범위(`3~5`, `1가~다`)로, 아니면 쉼표로 잇는다. 같은 예문의 하위 예문이 이어서 나오면
 * 기호만 쓴다. 예: `1가~다, 마`, `1, 1가`. `targets`에 없는 id는 뺀다.
 */
export function formatNumbers(targets: readonly ReferenceTarget[], ids: readonly string[]): string {
  const picked = targets.filter(({ id }) => ids.includes(id))
  const runs: ReferenceTarget[][] = []
  for (const target of picked) {
    const run = runs.at(-1)
    if (run && isNextTarget(targets, run.at(-1)!, target)) run.push(target)
    else runs.push([target])
  }
  // 둘만 이어진 것은 범위로 쓰지 않는다. 화면의 기본 모양(`(3), (4)`)과 같다.
  const items = runs.flatMap((run) => (run.length > 2 ? [run] : run.map((target) => [target])))

  /** 바로 앞에 쓴 하위 예문이 든 예문의 번호 */
  let previous: number | undefined
  return items
    .map((run) => {
      const first = run[0]!
      const last = run.length > 1 ? run.at(-1)! : undefined
      if (first.kind === 'example') {
        previous = undefined
        return last ? `${first.exampleNumber}~${last.exampleNumber}` : `${first.exampleNumber}`
      }
      const number = previous === first.exampleNumber ? '' : `${first.exampleNumber}`
      previous = first.exampleNumber
      return `${number}${first.label}${last ? `~${last.label}` : ''}`
    })
    .join(', ')
}

/** `next`가 `target` 바로 다음 예문이거나, 같은 예문 안의 바로 다음 하위 예문인지 본다. */
function isNextTarget(
  targets: readonly ReferenceTarget[],
  target: ReferenceTarget,
  next: ReferenceTarget,
): boolean {
  if (target.kind !== next.kind) return false
  if (target.kind === 'example') return next.exampleNumber === target.exampleNumber + 1
  return targets[targets.indexOf(target) + 1] === next
}

function normalize(text: string): string {
  return text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()
}
