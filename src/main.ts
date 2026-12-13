import './style.css'
import { createEditor } from './editor/createEditor'
import { createFileBar } from './editor/fileBar'
import { recoverDocument } from './editor/recoverDocument'
import { createToolbar } from './editor/toolbar'
import { browserFiles } from './storage/browserFiles'
import { browserRecovery } from './storage/browserRecovery'
import { loadLastSettings, saveLastSettings } from './storage/lastSettings'

const editor = createEditor(findElement('#editor'), loadLastSettings())
const documentFile = createFileBar(findElement('#file-bar'), editor, browserFiles)
createToolbar(findElement('#toolbar'), editor, { onChooseSettings: saveLastSettings })
void recoverDocument(editor, documentFile, browserRecovery, [
  findElement('#top-bar'),
  findElement('#editor'),
])

function findElement(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`화면에 ${selector} 요소가 없습니다.`)
  return element
}
