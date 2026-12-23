import type { Editor } from '@tiptap/core'
import { readSeenUpdate, writeSeenUpdate } from '../storage/updateRecord'
import { openReadingDialog } from './readingDialog'
import { UPDATE_NOTES, compareVersions, findAnnouncedNote, type UpdateNote } from './updateNotes'

/**
 * 새 기능이 들어간 최신 버전을 이 PC에서 아직 알리지 않았으면 그 버전에서 바뀐 것을 한 번 보여 준다.
 * 여러 버전을 건너뛰었어도 그 버전만 보여 준다. 지난 내용과 고침만 한 버전은 업데이트 내역 창에서 본다.
 * 기록을 읽거나 남길 수 없으면 열 때마다 나오지 않게 보여 주지 않는다.
 */
export function openUpdatesOnNewVersion(editor: Editor, notes: readonly UpdateNote[] = UPDATE_NOTES) {
  const announced = findAnnouncedNote(notes)
  const seen = readSeenUpdate()
  if (!announced || seen === undefined) return
  if (seen !== null && compareVersions(announced.version, seen) <= 0) return
  if (!writeSeenUpdate(announced.version)) return

  const intro = document.createElement('p')
  intro.textContent =
    '에디터가 새 버전으로 바뀌었습니다. 지난 내용은 위쪽의 [업데이트 내역]에서 볼 수 있습니다.'
  const section = document.createElement('section')
  const heading = document.createElement('h3')
  heading.textContent = versionTitle(announced)
  section.append(heading, createItemList(announced))
  openReadingDialog(editor, { name: 'update', title: '이번에 바뀐 것', content: [intro, section] })
}

/** 처음 쓰는 사람에게는 알리지 않도록, 지금까지의 알림을 모두 본 것으로 남긴다. */
export function markUpdatesSeen(notes: readonly UpdateNote[] = UPDATE_NOTES) {
  const announced = findAnnouncedNote(notes)
  if (announced) writeSeenUpdate(announced.version)
}

/**
 * 고침만 한 버전까지 모든 버전에서 바뀐 것을 최신 버전부터 보여 주는 창을 띄운다. 닫으면 편집기로 돌아간다.
 * 창을 열 때마다 새로 만들므로 늘 최신 버전만 펼친 채로 시작한다.
 */
export function openUpdateHistory(editor: Editor, notes: readonly UpdateNote[] = UPDATE_NOTES) {
  const content = notes.map((note, index) => {
    const details = document.createElement('details')
    details.open = index === 0
    const summary = document.createElement('summary')
    summary.textContent = versionTitle(note)
    details.append(summary, createItemList(note))
    return details
  })
  openReadingDialog(editor, { name: 'update-history', title: '업데이트 내역', content })
}

function versionTitle({ version }: UpdateNote): string {
  return `${version} 버전`
}

function createItemList({ items }: UpdateNote): HTMLElement {
  const list = document.createElement('ul')
  for (const text of items) {
    const item = document.createElement('li')
    item.textContent = text
    list.append(item)
  }
  return list
}
