import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import type { EditorState } from '@tiptap/pm/state'
import { resolveReference } from '../numbering/numbering'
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
  const targets: ReferenceTarget[] = []

  const add = (id: string, textblock: ProseMirrorNode) => {
    const entry = numbering.get(id)
    if (!entry) return
    const { kind, displayText, referenceText } = entry
    const label = entry.kind === 'subExample' ? entry.label : ''
    const number = `${entry.number}${label}`
    const text = readText(textblock, (ids) => resolveReference(numbering, ids, settings).text)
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

function normalize(text: string): string {
  return text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()
}

/** 글에 든 참조는 현재 번호로, 줄바꿈은 빈칸으로 바꿔 한 줄로 읽는다. */
function readText(
  textblock: ProseMirrorNode,
  readReference: (targetIds: readonly string[]) => string,
): string {
  return textblock.textBetween(0, textblock.content.size, '', (leaf) =>
    leaf.type.name === 'reference' ? readReference(leaf.attrs.targetIds) : ' ',
  )
}
