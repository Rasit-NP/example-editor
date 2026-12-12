import './style.css'
import { createEditor } from './editor/createEditor'

const element = document.querySelector<HTMLElement>('#editor')
if (!element) {
  throw new Error('편집기를 넣을 #editor 요소가 없습니다.')
}

createEditor(element)
