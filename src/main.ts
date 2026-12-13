import './style.css'
import { createEditor } from './editor/createEditor'
import { createFileBar } from './editor/fileBar'
import { openHelpOnFirstVisit } from './editor/helpDialog'
import { recoverDocument } from './editor/recoverDocument'
import { createToolbar } from './editor/toolbar'
import { browserFiles } from './storage/browserFiles'
import { browserRecovery } from './storage/browserRecovery'
import { loadLastSettings, saveLastSettings } from './storage/lastSettings'

const editor = createEditor(findElement('#editor'), loadLastSettings())
const documentFile = createFileBar(findElement('#file-bar'), editor, browserFiles)
createToolbar(findElement('#toolbar'), editor, { onChooseSettings: saveLastSettings })
// 복구를 묻거나 알리는 창과 겹치지 않게, 복구가 끝난 다음에 도움말을 띄운다.
void recoverDocument(editor, documentFile, browserRecovery, [
  findElement('#top-bar'),
  findElement('#editor'),
]).then(() => openHelpOnFirstVisit(editor))

function findElement(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`화면에 ${selector} 요소가 없습니다.`)
  return element
}
