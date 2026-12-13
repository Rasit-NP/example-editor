import './style.css'
import { createEditor } from './editor/createEditor'
import { createToolbar } from './editor/toolbar'
import { loadLastSettings, saveLastSettings } from './storage/lastSettings'

const editor = createEditor(findElement('#editor'), loadLastSettings())
createToolbar(findElement('#toolbar'), editor, { onChooseSettings: saveLastSettings })

function findElement(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`화면에 ${selector} 요소가 없습니다.`)
  return element
}
