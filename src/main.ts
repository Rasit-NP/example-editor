import './style.css'
import { createBibliographyPanel } from './editor/bibliographyPanel'
import { placeBibliographyPanel } from './editor/bibliographyPanelPlacement'
import { createEditor } from './editor/createEditor'
import { createFileBar } from './editor/fileBar'
import { openHelpOnFirstVisit } from './editor/helpDialog'
import { createLineNumbers } from './editor/lineNumbers'
import { recoverDocument } from './editor/recoverDocument'
import { openUpdatesOnNewVersion } from './editor/updateDialog'
import { createToolbar } from './editor/toolbar'
import {
  loadBibliographyPanelShown,
  loadBibliographyPanelWidth,
  saveBibliographyPanelShown,
  saveBibliographyPanelWidth,
} from './storage/bibliographyPanelChoice'
import { browserFiles } from './storage/browserFiles'
import { browserRecovery } from './storage/browserRecovery'
import { loadLastSettings, saveLastSettings } from './storage/lastSettings'
import { loadLineNumbersShown, saveLineNumbersShown } from './storage/lineNumbersChoice'

const editor = createEditor(findElement('#editor'), loadLastSettings())
const bibliographyPanel = createBibliographyPanel(
  findElement('#bibliography-panel'),
  editor,
  loadBibliographyPanelShown(),
)
const panelPlacement = placeBibliographyPanel(
  findElement('#bibliography-panel'),
  findElement('#editor'),
  { chosenWidth: loadBibliographyPanelWidth(), onChooseWidth: saveBibliographyPanelWidth },
)
bibliographyPanel.onToggle((isShown) => {
  panelPlacement.update()
  saveBibliographyPanelShown(isShown)
})
const documentFile = createFileBar(findElement('#file-bar'), editor, browserFiles, {
  confirmOpen: bibliographyPanel.confirmOpen,
})
const isLineNumbersShown = loadLineNumbersShown()
const lineNumbers = createLineNumbers(editor, isLineNumbersShown)
createToolbar(findElement('#toolbar'), editor, {
  onChooseSettings: saveLastSettings,
  isLineNumbersShown,
  onToggleLineNumbers: (isShown) => {
    lineNumbers.setShown(isShown)
    saveLineNumbersShown(isShown)
  },
  bibliographyPanel,
})
// 복구를 묻거나 알리는 창과 겹치지 않게, 복구가 끝난 다음에 도움말이나 업데이트 알림을 띄운다.
// 처음 쓰는 사람에게는 도움말만 보여 준다.
void recoverDocument(editor, documentFile, browserRecovery, [
  findElement('#top-bar'),
  findElement('#editor'),
  findElement('#bibliography-panel'),
]).then(() => {
  if (!openHelpOnFirstVisit(editor)) openUpdatesOnNewVersion(editor)
})

function findElement(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`화면에 ${selector} 요소가 없습니다.`)
  return element
}
