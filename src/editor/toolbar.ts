import type { Editor } from '@tiptap/core'
import type { Command } from '@tiptap/pm/state'
import { addSubExample, insertExample } from './exampleCommands'
import { runCommand } from './exampleKeymap'

/** 예문을 넣는 버튼을 주어진 요소 안에 만들고 편집기에 연결한다. */
export function createToolbar(element: HTMLElement, editor: Editor) {
  const addButton = (label: string, title: string, command: Command) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = label
    button.title = title
    button.addEventListener('click', () => {
      runCommand(editor.view, command)
      editor.view.focus()
    })
    element.append(button)
    return button
  }

  addButton('예문', '새 예문 넣기 (Ctrl+Enter)', insertExample)
  const subExampleButton = addButton('하위 예문', '하위 예문 추가 (Alt+Enter)', addSubExample)

  // 버튼을 눌러도 편집기의 커서가 사라지지 않게 한다.
  element.addEventListener('mousedown', (event) => event.preventDefault())

  const update = () => {
    subExampleButton.disabled = !addSubExample(editor.state)
  }
  editor.on('transaction', update)
  update()
}
