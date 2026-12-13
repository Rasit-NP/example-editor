import './style.css'
import { createEditor } from './editor/createEditor'
import { createFileBar } from './editor/fileBar'
import { createToolbar } from './editor/toolbar'
import { browserFiles } from './storage/browserFiles'
import { loadLastSettings, saveLastSettings } from './storage/lastSettings'

const editor = createEditor(findElement('#editor'), loadLastSettings())
createFileBar(findElement('#file-bar'), editor, browserFiles)
createToolbar(findElement('#toolbar'), editor, { onChooseSettings: saveLastSettings })

function findElement(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`화면에 ${selector} 요소가 없습니다.`)
  return element
}
