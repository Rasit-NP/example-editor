import { describe, expect, it, vi } from 'vitest'
import { createButton, createIconButton, createTextInput, withFieldIcon } from './elements'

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

  it('아이콘은 글자 앞에 두고, 화면 낭독기가 읽지 않게 한다', () => {
    const button = createButton('추가', undefined, 'add')
    const icon = button.firstElementChild!
    expect(icon.tagName).toBe('svg')
    expect(icon.getAttribute('aria-hidden')).toBe('true')
    expect(icon.nextSibling!.textContent).toBe('추가')
    expect(button.textContent).toBe('추가')
  })
})

describe('createIconButton', () => {
  it('글자 대신 아이콘만 보이고 이름은 읽히는 버튼을 만든다', () => {
    const button = createIconButton('닫기', 'dismiss')
    expect(button.type).toBe('button')
    expect(button.textContent).toBe('')
    expect(button.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(1)
    expect(button.getAttribute('aria-label')).toBe('닫기')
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

describe('withFieldIcon', () => {
  it('찾기 칸과 고르는 칸을 읽히지 않는 서로 다른 아이콘과 함께 묶는다', () => {
    const input = createTextInput()
    const select = document.createElement('select')
    const [search, choice] = [withFieldIcon(input), withFieldIcon(select)]
    expect(search.firstElementChild).toBe(input)
    expect(choice.firstElementChild).toBe(select)
    const icons = [search, choice].map((field) => field.querySelector('svg[aria-hidden="true"]')!)
    expect(icons[0]!.innerHTML).not.toBe(icons[1]!.innerHTML)
  })
})
