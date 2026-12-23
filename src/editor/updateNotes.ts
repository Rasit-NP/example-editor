import source from './updateNotes.md?raw'

const VERSION = /^\d+\.\d+\.\d+$/

export interface UpdateNote {
  /** `1.1.0`처럼 v를 붙이지 않은 버전 번호 */
  version: string
  /** 실사용자에게 그대로 보여 주는 바뀐 것 */
  items: string[]
}

/** 고침만 한 버전까지 모든 버전에서 바뀐 것. 최신 버전이 먼저다. */
export const UPDATE_NOTES: readonly UpdateNote[] = parseUpdateNotes(source)

/**
 * 알림 파일을 읽는다. 첫 `## 버전` 앞의 글은 파일의 설명이다.
 * 그 뒤에는 `- `로 시작하는 줄과 빈 줄만 쓸 수 있다. 틀리게 쓰면 테스트에서 드러나게 오류를 낸다.
 */
export function parseUpdateNotes(text: string): UpdateNote[] {
  const notes: UpdateNote[] = []
  for (const [index, rawLine] of text.split(/\r?\n/).entries()) {
    const line = rawLine.trim()
    const current = notes.at(-1)
    if (line.startsWith('## ')) {
      const version = line.slice(3).trim()
      if (!VERSION.test(version)) throw new Error(`${index + 1}번째 줄의 버전이 틀립니다: ${line}`)
      notes.push({ version, items: [] })
    } else if (!current || line === '') {
      continue
    } else if (line.startsWith('- ')) {
      current.items.push(line.slice(2).trim())
    } else {
      throw new Error(`${index + 1}번째 줄은 "- "로 시작해야 합니다: ${line}`)
    }
  }
  for (const { version, items } of notes) {
    if (items.length === 0) throw new Error(`${version}에 바뀐 것이 없습니다.`)
  }
  return notes.sort((a, b) => compareVersions(b.version, a.version))
}

/**
 * 에디터를 열 때 알릴 버전이다. 새 기능이 들어간 버전 가운데 최신 것 하나이고, 없으면 undefined다.
 * 버전의 마지막 자리가 0이 아니면 고침만 한 버전이라 알리지 않는다.
 */
export function findAnnouncedNote(notes: readonly UpdateNote[]): UpdateNote | undefined {
  return notes.find(({ version }) => version.endsWith('.0'))
}

/** a가 b보다 새 버전이면 양수, 같으면 0, 옛 버전이면 음수다. */
export function compareVersions(a: string, b: string): number {
  const left = a.split('.').map(Number)
  const right = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0)
    if (difference !== 0) return difference
  }
  return 0
}
