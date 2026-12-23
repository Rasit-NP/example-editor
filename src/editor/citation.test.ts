import { undoDepth } from '@tiptap/pm/history'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Source } from '../bibliography/source'
import { getSources, putSource, removeSource } from './bibliography'
import { findCitationsOf, getCitableSources, getCitedIds } from './citationDisplay'
import { getNumbering } from './exampleNumbering'
import { TestEditor } from './testEditor'

const NEW_EXAMPLE = { ctrlKey: true }

let test: TestEditor

function source(id: string, name: string, year: string, title: string): Source {
  return { id, type: 'book', authors: [{ name, given: '' }], year, title }
}

function open(...lines: string[]) {
  test?.destroy()
  test = new TestEditor(...lines)
  for (const one of [
    source('sa', '김철수', '2010', '사동문'),
    source('pi', '김철수', '2010', '피동문'),
    source('lee', '이영희', '2015', '조사'),
  ]) {
    putSource(test.editor, one)
  }
}

beforeEach(() => open('|', '(1) 예문', '가. 하위'))
afterEach(() => test.destroy())

const firstLine = () => test.lines()[0]?.replaceAll('|', '')
const citation = () => test.dom.querySelector<HTMLElement>('.citation')!

describe('인용의 글자', () => {
  it('본문, 예문, 하위 예문에서 저자와 연도로 보이고 문서에는 글자를 남기지 않는다', () => {
    test.cite('lee:35')
    test.putCursor('예문')
    test.cite(['sa', 'lee'], 'parenthetical')
    test.putCursor('하위')
    test.cite('lee')
    expect(test.lines()).toEqual([
      '[이영희(2015: 35)]',
      '(1) 예문[(김철수 2010, 이영희 2015)]',
      '가. 하위[이영희(2015)]|',
    ])
    const { content } = test.editor.getJSON()
    expect(content[0]!.content).toEqual([
      {
        type: 'citation',
        attrs: { cited: [{ sourceId: 'lee', pages: '35' }], style: 'narrative' },
      },
    ])
  })

  it('굵게와 밑줄이 그대로 남는다', () => {
    test.cite('lee')
    test.editor.chain().setTextSelection({ from: 1, to: 2 }).toggleBold().toggleUnderline().run()
    expect(test.dom.querySelector('strong u .citation, u strong .citation')).not.toBeNull()
  })

  it('저자와 연도가 같은 문헌은 둘 다 인용했을 때만 구별하고, 하나를 더는 인용하지 않으면 돌아온다', () => {
    test.cite('pi')
    expect(firstLine()).toBe('[김철수(2010)]')
    test.cite('sa')
    expect(firstLine()).toBe('[김철수(2010b)][김철수(2010a)]')
    test.undo()
    expect(firstLine()).toBe('[김철수(2010)]')
  })

  it('문헌의 저자나 연도를 고치면 모든 인용이 바뀌고 실행 취소로 돌아온다', () => {
    test.cite('lee')
    test.putCursor('예문')
    test.cite('lee:7', 'parenthetical')
    putSource(test.editor, source('lee', '이순희', '2016', '조사'))
    expect(test.lines().slice(0, 2)).toEqual(['[이순희(2016)]', '(1) 예문[(이순희 2016: 7)]|'])
    test.undo()
    expect(test.lines().slice(0, 2)).toEqual(['[이영희(2015)]', '(1) 예문[(이영희 2015: 7)]|'])
  })

  it('문헌만 바뀌면 예문 번호는 다시 매기지 않는다', () => {
    test.cite('lee')
    const numbering = getNumbering(test.editor.state)
    putSource(test.editor, source('lee', '이순희', '2016', '조사'))
    expect(getNumbering(test.editor.state)).toBe(numbering)
  })

  it('글만 쓰면 문헌을 다시 늘어놓지 않는다', () => {
    test.cite(['sa', 'pi'])
    const citable = getCitableSources(test.editor.state)
    const cited = getCitedIds(test.editor.state)
    const { firstChild } = citation()
    test.type('는 말했다')
    expect(getCitableSources(test.editor.state)).toBe(citable)
    expect(getCitedIds(test.editor.state)).toBe(cited)
    expect(citation().firstChild).toBe(firstChild)
  })
})

describe('인용한 문헌을 지울 때', () => {
  it('지운 문헌만 빠지고, 남은 것이 없으면 오류가 되며, 실행 취소 한 번에 모두 돌아온다', () => {
    test.cite('sa')
    test.cite('pi')
    test.cite(['pi', 'lee'], 'parenthetical')
    const before = '[김철수(2010a)][김철수(2010b)][(김철수 2010b, 이영희 2015)]'
    expect(firstLine()).toBe(before)
    expect(findCitationsOf(test.editor.state, 'pi')).toEqual([{ isBroken: true }, { isBroken: false }])
    removeSource(test.editor, 'pi')
    expect(firstLine()).toBe('[김철수(2010)][(??)][(이영희 2015)]')
    expect([...test.dom.querySelectorAll('.citation.broken')]).toHaveLength(1)
    test.undo()
    expect(firstLine()).toBe(before)
    expect(test.dom.querySelector('.citation.broken')).toBeNull()
    test.redo()
    expect(firstLine()).toBe('[김철수(2010)][(??)][(이영희 2015)]')
  })

  it('이미 지운 문헌을 함께 가리키던 인용은 마지막 문헌을 지우면 오류가 된다고 본다', () => {
    test.cite(['pi', 'lee'])
    removeSource(test.editor, 'pi')
    expect(findCitationsOf(test.editor.state, 'lee')).toEqual([{ isBroken: true }])
  })
})

describe('조사', () => {
  it('인용 뒤의 조사는 고치지 않고, 같은 줄의 참조 뒤는 고친다', () => {
    open('|[(2)]는 글', '(1) 하나', '(2) 둘')
    test.cite('lee')
    test.type('은 ')
    putSource(test.editor, source('lee', '박민숙', '2015', '조사'))
    expect(firstLine()).toBe('[박민숙(2015)]은 [(2)]는 글')
    test.putCursor('하나')
    test.press('Enter', NEW_EXAMPLE)
    expect(firstLine()).toBe('[박민숙(2015)]은 [(3)]은 글')
  })
})

describe('복사와 붙이기', () => {
  it('글자로 담기고, 편집기에 붙이면 같은 문헌을 가리키는 인용이 된다', () => {
    test.cite('lee:35')
    test.editor.commands.setTextSelection({ from: 1, to: 2 })
    const clipboard = test.copy()
    expect(clipboard.getData('text/plain')).toBe('이영희(2015: 35)')
    test.putCursor('예문')
    test.paste(clipboard)
    expect(test.lines()[1]).toBe('(1) 예문[이영희(2015: 35)]|')
    putSource(test.editor, source('lee', '이순희', '2015', '조사'))
    expect(test.lines()[1]).toBe('(1) 예문[이순희(2015: 35)]|')
  })

  it('일부만 복사해도 구별하는 글자는 문서 전체를 따른다', () => {
    test.cite('sa')
    test.cite('pi')
    test.editor.commands.setTextSelection({ from: 2, to: 3 })
    expect(test.copy().getData('text/plain')).toBe('김철수(2010b)')
  })

  it('그 문헌이 없는 문서에 붙이면 (??)로 보인다', () => {
    test.cite('lee')
    test.editor.commands.setTextSelection({ from: 1, to: 2 })
    const clipboard = test.copy()
    const other = new TestEditor('|')
    other.paste(clipboard)
    expect(other.lines()).toEqual(['[(??)]|'])
    expect(getSources(other.editor.state)).toEqual([])
    other.destroy()
  })

  it('예문을 잘라서 옮겨도 그 안의 인용이 그대로다', () => {
    test.putCursor('하위')
    test.cite('lee', 'parenthetical')
    test.click('(1)')
    const clipboard = test.cut()
    expect(test.dialog()).toBeNull()
    test.paste(clipboard)
    expect(test.lines().map((line) => line.replaceAll('|', ''))).toContain('가. 하위[(이영희 2015)]')
  })

  it('망가진 인용을 붙여도 오류가 나지 않는다', () => {
    const error = vi.spyOn(console, 'error')
    test.editor.commands.insertContent('<span data-type="citation" data-cited="[1" data-style="x"></span>')
    expect(firstLine()).toBe('[(??)]')
    expect(error).not.toHaveBeenCalled()
  })
})

it('인용을 넣은 것과 문헌을 고친 것을 차례대로 되돌린다', () => {
  const depth = undoDepth(test.editor.state)
  test.cite('lee')
  putSource(test.editor, source('lee', '이순희', '2015', '조사'))
  test.type('는')
  expect(undoDepth(test.editor.state)).toBe(depth + 3)
  test.undo()
  expect(firstLine()).toBe('[이순희(2015)]')
  test.undo()
  expect(firstLine()).toBe('[이영희(2015)]')
  test.undo()
  expect(firstLine()).toBe('')
})
