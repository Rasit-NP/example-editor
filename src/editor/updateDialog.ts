import type { Editor } from '@tiptap/core'
import { readSeenUpdate, writeSeenUpdate } from '../storage/updateRecord'
import { openReadingDialog } from './readingDialog'
import { UPDATE_NOTES, compareVersions, type UpdateNote } from './updateNotes'

/**
 * 알림 내용이 있는 버전 가운데 이 PC에서 아직 알리지 않은 것을, 최신 것부터 한 창에 모아 한 번 보여 준다.
 * 기록을 읽거나 남길 수 없으면 열 때마다 나오지 않게 보여 주지 않는다.
 */
export function openUpdatesOnNewVersion(editor: Editor, notes: readonly UpdateNote[] = UPDATE_NOTES) {
  const seen = readSeenUpdate()
  if (seen === undefined) return
  const unseen = notes.filter(({ version }) => seen === null || compareVersions(version, seen) > 0)
  if (unseen.length === 0) return
  if (!writeSeenUpdate(notes[0]!.version)) return

  const intro = document.createElement('p')
  intro.textContent =
    '에디터가 새 버전으로 바뀌었습니다. 이 내용은 [도움말]의 맨 아래에서 다시 볼 수 있습니다.'
  openReadingDialog(editor, {
    name: 'update',
    title: '이번에 바뀐 것',
    content: [intro, ...unseen.map((note) => createNoteSection(note, 'h3'))],
  })
}

/** 처음 쓰는 사람에게는 알리지 않도록, 지금까지의 알림을 모두 본 것으로 남긴다. */
export function markUpdatesSeen(notes: readonly UpdateNote[] = UPDATE_NOTES) {
  const latest = notes[0]
  if (latest) writeSeenUpdate(latest.version)
}

/** 한 버전에서 바뀐 것. 제목에 버전을 쓴다. */
export function createNoteSection({ version, items }: UpdateNote, heading: 'h3' | 'h4') {
  const section = document.createElement('section')
  const title = document.createElement(heading)
  title.textContent = `${version} 버전`
  const list = document.createElement('ul')
  for (const item of items) {
    const line = document.createElement('li')
    line.textContent = item
    list.append(line)
  }
  section.append(title, list)
  return section
}
