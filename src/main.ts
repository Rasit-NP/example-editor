import './style.css'
import { createEditor } from './editor/createEditor'
import { createToolbar } from './editor/toolbar'

createToolbar(findElement('#toolbar'), createEditor(findElement('#editor')))

function findElement(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`화면에 ${selector} 요소가 없습니다.`)
  return element
}
