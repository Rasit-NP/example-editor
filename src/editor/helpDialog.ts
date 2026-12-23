import type { Editor } from '@tiptap/core'
import { JOSA_LABELS } from '../numbering/josa'
import { claimFirstHelp } from '../storage/helpRecord'
import { openReadingDialog } from './readingDialog'
import { createNoteSection, markUpdatesSeen } from './updateDialog'
import { UPDATE_NOTES } from './updateNotes'

interface HelpSection {
  title: string
  /** 하려는 일과 그때 누르는 키 */
  keys?: readonly (readonly [action: string, keys: string])[]
  notes?: readonly string[]
  /** 알림 아래에 접어 두는 목록. `summary`를 누르면 짧은 글을 한 줄에 여러 개씩 펼쳐 보여 준다. */
  folded?: { summary: string; items: readonly string[] }
}

/** 도움말에 담는 내용. `로 감싼 것은 누르는 키나 입력하는 글자다. */
const SECTIONS: readonly HelpSection[] = [
  {
    title: '예문 쓰기',
    keys: [
      ['새 예문 넣기', '`Ctrl+Enter`'],
      ['쓴 글을 첫 하위 예문으로 바꾸기', '`Tab`'],
      ['첫 하위 예문으로 바꾼 글 되돌리기', '`Shift+Tab`'],
      ['하위 예문 추가하기', '`Alt+Enter`'],
      ['하위 예문에서 다음 하위 예문 추가하기', '`Enter`'],
      ['빈 하위 예문에서 본문으로 나가기', '`Enter`'],
      ['같은 예문 안에서 줄 바꾸기', '`Shift+Enter`'],
    ],
  },
  {
    title: '참조 넣기',
    keys: [
      ['목록에서 여러 개 고르기', '`Ctrl+클릭` `Shift+클릭` `Shift+↑` `Shift+↓`'],
      ['넣은 참조 고치기', '참조를 클릭하고 `Ctrl+K`'],
    ],
    notes: [
      '`((`나 `Ctrl+K`를 누르고 `3`이나 `1가`처럼 번호를 입력한 뒤 `Enter`를 누릅니다.',
      '`3~5`, `1가~다`, `1가,나`처럼 입력하면 여러 예문을 참조 하나로 넣습니다.',
      '참조가 가리키는 예문을 지우면 그 참조에서 조용히 빠집니다. 모두 지우면 `(??)`로 표시됩니다.',
      '예문이 옮겨지면 참조 번호도 저절로 바뀝니다.',
      '참조 바로 뒤에 붙여 쓴 조사도 번호에 맞춰 저절로 고쳐집니다. 쓰는 동안에는 그대로 두고, 띄어 쓰거나 커서를 옮기면 고칩니다.',
    ],
  },
  {
    title: '저절로 고쳐지는 조사',
    notes: [
      '참조 바로 뒤에 붙여 쓴 아래의 조사는 번호에 맞춰 저절로 고쳐집니다. 띄어 쓴 글은 고치지 않습니다.',
      "이/가와 (이)라 두 가지는 뒤에 다른 글자가 붙지 않을 때만 고칩니다. 예를 들어 '(2)라벨'은 그대로 둡니다.",
    ],
    // 실제로 맞추는 목록에서 만든다. 조사를 더하면 도움말도 따라간다.
    folded: { summary: `조사 목록 보기 (${JOSA_LABELS.length}개)`, items: JOSA_LABELS },
  },
  {
    title: '참고문헌과 인용',
    keys: [
      ['본문에 인용 넣기', '`Ctrl+Shift+K`'],
      ['여러 문헌을 한 인용에 담기', '`Ctrl+Enter` `Ctrl+클릭`'],
      ['넣은 인용 고치기', '인용을 클릭하고 `Ctrl+Shift+K`'],
    ],
    notes: [
      '[참고문헌]을 누르면 오른쪽에 패널이 열립니다. [추가]를 눌러 문헌을 넣고, 넣은 문헌을 누르면 고치거나 지울 수 있습니다.',
      '패널에서 문헌의 [인용]을 눌러도 본문의 커서 자리에 들어갑니다.',
      '문헌을 고치면 그 문헌의 인용이 모두 바뀝니다. 저자와 연도가 같은 문헌은 `2010a`, `2010b`로 저절로 구별됩니다.',
      '인용한 문헌을 지우면 그 인용에서 빠집니다. 가리키는 문헌이 모두 없어지면 `(??)`로 표시됩니다.',
      '인용 뒤의 조사는 저절로 고쳐지지 않습니다.',
    ],
  },
  {
    title: '옮기기와 지우기',
    keys: [
      ['하위 예문 옮기기', '`Alt+↑` `Alt+↓`'],
      ['예문 옮기기', '`Alt+Shift+↑` `Alt+Shift+↓`'],
    ],
    notes: [
      '번호나 기호를 끌어서 옮길 수도 있습니다.',
      '번호나 기호를 클릭하면 통째로 선택되어 복사하거나 잘라내거나 지울 수 있습니다.',
    ],
  },
  {
    title: '글자 모양',
    keys: [
      ['굵게', '`Ctrl+B`'],
      ['밑줄', '`Ctrl+U`'],
    ],
  },
  {
    title: '줄 번호',
    notes: [
      '왼쪽의 숫자는 화면에 보이는 줄의 번호입니다. 다른 사람과 같은 화면을 보며 "12번째 줄"처럼 위치를 말할 때 씁니다.',
      '[줄 번호]를 누르면 끄고 켤 수 있습니다.',
      '한글로 옮긴 글의 줄과는 다릅니다. 창이 아주 좁거나 글꼴이 다른 PC에서도 달라질 수 있습니다.',
    ],
  },
  {
    title: '저장',
    keys: [
      ['저장하기', '`Ctrl+S`'],
      ['열기', '`Ctrl+O`'],
    ],
    notes: [
      '파일에는 자동으로 저장되지 않으므로 직접 저장해야 합니다.',
      '원고는 이 PC에만 저장되고 인터넷으로 보내지 않습니다.',
    ],
  },
  {
    title: '한글로 옮기기',
    notes: [
      '[전체 복사]를 누르고 한글에서 `Ctrl+V`를 누릅니다.',
      '번호와 참조, 인용이 글자로 바뀌고, 글의 끝에 참고문헌 목록이 함께 담깁니다. 일부만 선택해 복사하면 목록은 담기지 않습니다.',
      '목록에는 인용한 문헌과 사전·말뭉치·웹 자료가 들어갑니다. 각주에서만 인용한 문헌은 패널에서 [목록에 넣기]를 켭니다.',
      '표, 각주, 그 밖의 서식은 한글에서 넣습니다.',
    ],
  },
  {
    title: '설정',
    notes: [
      '[설정]에서 예문 번호와 참조, 본문 인용, 참고문헌 목록의 모양을 바꿉니다. 설정은 문서와 함께 저장됩니다.',
      '참고문헌 목록은 문헌의 종류마다 `{저자}({연도}), 『{제목}』`처럼 틀을 써서 바꿉니다. [기본 모양으로]를 누르면 돌아옵니다.',
    ],
  },
]

/** 도움말 창을 띄운다. 닫으면 편집기로 돌아간다. 문서와 선택은 바꾸지 않는다. */
export function openHelpDialog(editor: Editor) {
  const content = [...SECTIONS.map(createSection)]
  if (UPDATE_NOTES.length > 0) content.push(createRecentSection())
  openReadingDialog(editor, { name: 'help', title: '도움말', content })
}

/**
 * 이 PC에서 에디터를 처음 열었으면 도움말 창을 띄우고 true를 돌려준다.
 * 처음 쓰는 사람에게는 업데이트 알림을 보여 주지 않도록, 지금까지의 알림을 본 것으로 남긴다.
 */
export function openHelpOnFirstVisit(editor: Editor): boolean {
  if (!claimFirstHelp()) return false
  markUpdatesSeen()
  openHelpDialog(editor)
  return true
}

/** 맨 아래의 "최근에 바뀐 것". 업데이트 알림의 내용을 최신 버전부터 다시 보여 준다. */
function createRecentSection(): HTMLElement {
  const section = document.createElement('section')
  const heading = document.createElement('h3')
  heading.textContent = '최근에 바뀐 것'
  section.append(heading, ...UPDATE_NOTES.map((note) => createNoteSection(note, 'h4')))
  return section
}

function createSection({ title, keys = [], notes = [], folded }: HelpSection): HTMLElement {
  const section = document.createElement('section')
  const heading = document.createElement('h3')
  heading.textContent = title
  section.append(heading)

  if (keys.length > 0) {
    const list = document.createElement('dl')
    for (const [action, text] of keys) {
      const row = document.createElement('div')
      const term = document.createElement('dt')
      term.textContent = action
      const description = document.createElement('dd')
      appendText(description, text)
      row.append(term, description)
      list.append(row)
    }
    section.append(list)
  }
  if (notes.length > 0) {
    const list = document.createElement('ul')
    for (const note of notes) {
      const item = document.createElement('li')
      appendText(item, note)
      list.append(item)
    }
    section.append(list)
  }
  if (folded) {
    // 닫힌 채로 시작한다. 창을 열 때마다 새로 만들므로 펼친 상태는 남지 않는다.
    const details = document.createElement('details')
    const summary = document.createElement('summary')
    summary.textContent = folded.summary
    const list = document.createElement('ul')
    list.className = 'help-items'
    for (const text of folded.items) {
      const item = document.createElement('li')
      item.textContent = text
      list.append(item)
    }
    details.append(summary, list)
    section.append(details)
  }
  return section
}

/** 글을 넣는다. `로 감싼 부분은 `<kbd>`로 만든다. */
function appendText(element: HTMLElement, text: string) {
  text.split('`').forEach((part, index) => {
    if (index % 2 === 0) {
      element.append(part)
      return
    }
    const key = document.createElement('kbd')
    key.textContent = part
    element.append(key)
  })
}
