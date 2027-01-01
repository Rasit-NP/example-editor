import { describe, expect, it, vi } from 'vitest'
import { createButton, createTextInput } from './elements'

describe('createButton', () => {
  it('폼 안에서 눌러도 폼을 보내지 않고 주어진 동작만 한다', () => {
    const onClick = vi.fn()
    const onSubmit = vi.fn((event: Event) => event.preventDefault())
    const form = document.createElement('form')
    form.addEventListener('submit', onSubmit)
    const button = createButton('닫기', onClick)
    form.append(button)
    document.body.append(form)

    button.click()

    expect(button.type).toBe('button')
    expect(button.textContent).toBe('닫기')
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(onSubmit).not.toHaveBeenCalled()
    form.remove()
  })

  it('동작 없이 만들어 나중에 붙일 수 있다', () => {
    const button = createButton('추가')
    const onClick = vi.fn()
    button.addEventListener('click', onClick)
    button.click()
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('설명과 class는 붙이지 않는다', () => {
    expect(createButton('추가').getAttributeNames()).toEqual(['type'])
  })
})

describe('createTextInput', () => {
  it('자동 완성과 맞춤법 검사를 끈 글 입력 칸을 만든다', () => {
    const input = createTextInput()
    expect(input.type).toBe('text')
    expect(input.autocomplete).toBe('off')
    expect(input.spellcheck).toBe(false)
    expect(input.hasAttribute('placeholder')).toBe(false)
  })

  it('비어 있을 때 보일 글을 정할 수 있다', () => {
    expect(createTextInput('번호나 글로 찾기').placeholder).toBe('번호나 글로 찾기')
  })
})
