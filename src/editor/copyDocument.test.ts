import { undoDepth } from '@tiptap/pm/history'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_BIBLIOGRAPHY_SETTINGS } from '../bibliography/settings'
import type { Source } from '../bibliography/source'
import { createDocumentFile } from '../storage/documentFile'
import { MemoryFiles } from '../storage/memoryFiles'
import { markListed, putSource } from './bibliography'
import { setBibliographySettings } from './citationDisplay'
import { TestClipboard, TestEditor } from './testEditor'
import { createToolbar } from './toolbar'

describe('[전체 복사]', () => {
  let test: TestEditor
  let toolbar: HTMLElement
  /** 마지막으로 복사된 것. 복사하지 않았으면 null이다. */
  let copied: TestClipboard | null

  beforeEach(() => {
    vi.useFakeTimers()
    copied = null
    // jsdom에는 복사 명령이 없다. 브라우저처럼 초점이 있는 곳에 이벤트를 보낸다.
    document.execCommand = () => {
      const clipboardData = new TestClipboard()
      const event = new Event('copy', { bubbles: true, cancelable: true })
      document.activeElement!.dispatchEvent(Object.assign(event, { clipboardData }))
      if (event.defaultPrevented) copied = clipboardData
      return event.defaultPrevented
    }
    toolbar = document.createElement('div')
    document.body.append(toolbar)
  })

  afterEach(() => {
    vi.useRealTimers()
    Reflect.deleteProperty(document, 'execCommand')
    test.dialog()?.remove()
    test.destroy()
    toolbar.remove()
  })

  function open(...lines: string[]) {
    test = new TestEditor(...lines)
    createToolbar(toolbar, test.editor)
  }

  async function copyAll() {
    const buttons = [...toolbar.querySelectorAll('button')]
    buttons.find(({ textContent }) => textContent === '전체 복사')!.click()
    await vi.advanceTimersByTimeAsync(0)
  }

  async function answer(label: '그대로 복사' | '취소') {
    test.answer(label)
    await vi.advanceTimersByTimeAsync(0)
  }

  const status = () => toolbar.querySelector('[role=status]')!.textContent

  it('선택한 것과 상관없이 문서 전체를 복사하고 잠시 알린다', async () => {
    open('본문 |[(1가)]|은', '(1) ', '가. 하나', '(2) 둘')
    await copyAll()
    expect(copied?.getData('text/plain')).toBe('본문 (1가)은\r\n\t(1)\t가. 하나\r\n\t(2)\t둘')
    expect(copied?.getData('text/html')).toContain('\t(1)\t가. 하나</p>')
    expect(status()).toBe('복사했습니다')
    expect(test.dialog()).toBeNull()

    await vi.advanceTimersByTimeAsync(4000)
    await copyAll()
    await vi.advanceTimersByTimeAsync(4000)
    expect(status()).toBe('복사했습니다')
    await vi.advanceTimersByTimeAsync(1000)
    expect(status()).toBe('')
  })

  it('문서, 선택, 실행 취소 기록, 저장하지 않은 변경의 표시를 바꾸지 않는다', async () => {
    open('문단', '(1) 하나|')
    const file = createDocumentFile(test.editor, new MemoryFiles(), {
      confirmDiscard: async () => true,
      confirmOverwrite: async () => true,
      notify: async () => {},
    })
    const { isDirty } = file.getState()
    test.click('(1)')
    const { doc, selection } = test.editor.state
    const depth = undoDepth(test.editor.state)
    await copyAll()
    expect(copied).not.toBeNull()
    expect(test.editor.state.doc).toBe(doc)
    expect(test.editor.state.selection.eq(selection)).toBe(true)
    expect(undoDepth(test.editor.state)).toBe(depth)
    expect(file.getState().isDirty).toBe(isDirty)
    expect(document.activeElement).toBe(test.dom)
  })

  it('끝난 다음의 Ctrl+C는 선택한 것만 복사한다', async () => {
    open('|하나|', '둘')
    await copyAll()
    expect(test.copy().getData('text/plain')).toBe('하나')
  })

  it('이 편집기에 붙이면 번호가 글자가 아니라 예문으로 들어간다', async () => {
    open('(1) 하나', '가. [(1)]|')
    await copyAll()
    test.paste(copied!)
    expect(test.lines()).toEqual(['(1) 하나', '가. [(1)]', '(2) 하나', '가. [(2)]|'])
  })

  it('오류 참조가 있으면 개수를 알리고, [그대로 복사]를 눌러야 복사한다', async () => {
    open('[(9)], [(8)]|', '(1) 하나')
    await copyAll()
    expect(test.question()).toContain('오류 참조가 2개 있습니다')
    expect(document.activeElement?.textContent).toBe('취소')
    await answer('취소')
    expect(copied).toBeNull()
    expect(status()).toBe('')
    expect(document.activeElement).toBe(test.dom)

    await copyAll()
    await answer('그대로 복사')
    expect(copied?.getData('text/plain')).toBe('(??), (??)\r\n\t(1)\t하나')
    expect(status()).toBe('복사했습니다')
  })

  it.each([
    ['인용만', '|', '오류 인용이 1개 있습니다'],
    ['참조와 인용이', '[(9)]|', '오류 참조와 인용이 2개 있습니다'],
  ])('%s 오류여도 알린다', async (_name, line, question) => {
    open(line)
    test.cite('없는 문헌')
    await copyAll()
    expect(test.question()).toContain(question)
    await answer('그대로 복사')
    expect(copied?.getData('text/plain')).toContain('(??)')
  })

  it('인용을 화면에 보이는 글자로 담고, 고칠 것이 없으면 묻지 않는다', async () => {
    open('|', '(1) 하나')
    const authors = [{ name: '김철수', given: '' }]
    for (const id of ['가', '나']) {
      putSource(test.editor, { id, type: 'book', authors, year: '2010', title: id })
    }
    test.cite('나:35')
    test.putCursor('하나')
    test.cite(['가', '나'], 'parenthetical')
    await copyAll()
    expect(test.dialog()).toBeNull()
    expect(copied?.getData('text/plain')).toBe(
      [
        '김철수(2010b: 35)',
        '\t(1)\t하나(김철수 2010a, 2010b)',
        '',
        '참고문헌',
        '김철수(2010a), 『가』.',
        '김철수(2010b), 『나』.',
      ].join('\r\n'),
    )
  })

  describe('참고문헌 목록', () => {
    const korean = (...names: string[]) => names.map((name) => ({ name, given: '' }))
    /** 정한 모양을 확인하는 네 문헌. 목록의 순서와 다르게 넣는다. */
    const samples: Source[] = [
      {
        id: 'language',
        type: 'foreignArticle',
        authors: [
          { name: 'Coleman', given: 'Linda' },
          { name: 'Kay', given: 'Paul' },
        ],
        year: '1981',
        title: 'Prototype semantics',
        journal: 'Language',
        volume: '57:1',
        pages: '26-44',
      },
      {
        id: 'book',
        type: 'foreignBook',
        authors: [{ name: 'Claridge', given: 'Claudia' }],
        year: '2011',
        title: 'Hyperbole in English',
        place: 'Cambridge',
        publisher: 'Cambridge University Press',
      },
      {
        id: 'thesis',
        type: 'thesis',
        authors: korean('이영희'),
        year: '2015',
        title: '조사 연구',
        degree: 'doctor',
        university: '한국대학교',
      },
      {
        id: 'article',
        type: 'article',
        authors: korean('김철수', '박민수'),
        year: '2010',
        title: '사동문 연구',
        journal: '국어학',
        volume: '81',
        society: '국어학회',
        pages: '145-189',
      },
    ]
    const book = (id: string, more = {}): Source => ({
      id,
      type: 'book',
      authors: korean('최지우'),
      year: '2020',
      title: id,
      ...more,
    })
    /** 복사한 글에서 본문을 뺀 줄 */
    const copiedList = () => copied!.getData('text/plain').split('\r\n').slice(1)

    it('인용한 문헌을 패널과 같은 순서와 모양으로 담고, 외국 문헌의 제목은 기울인다', async () => {
      open('글|')
      for (const source of samples) putSource(test.editor, source)
      test.cite(['language', 'book', 'thesis', 'article'], 'parenthetical')
      await copyAll()
      expect(copiedList()).toEqual([
        '',
        '참고문헌',
        '김철수·박민수(2010), 「사동문 연구」, 『국어학』 81, 국어학회, 145-189.',
        '이영희(2015), 『조사 연구』, 한국대학교 박사학위논문.',
        'Claridge, Claudia. (2011), Hyperbole in English, Cambridge: Cambridge University Press.',
        'Coleman, Linda and Paul Kay. (1981), Prototype semantics. Language 57:1, 26-44.',
      ])
      const html = copied!.getData('text/html')
      expect(html.match(/<i>.*?<\/i>/g)).toEqual([
        '<i>Hyperbole in English</i>',
        '<i>Language</i>',
      ])
      expect(html).toContain('>참고문헌</p>')
    })

    it('인용하지 않은 책은 표시했을 때만, 사전은 그대로 담는다', async () => {
      open('글|')
      putSource(test.editor, book('책'))
      await copyAll()
      expect(copiedList()).toEqual([])
      expect(copied!.getData('text/html')).not.toContain('참고문헌')

      putSource(test.editor, book('사전', { type: 'database', authors: korean('국립국어원') }))
      await copyAll()
      expect(copiedList()).toEqual(['', '참고문헌', '국립국어원(2020), 『사전』.'])

      markListed(test.editor, '책', true)
      await copyAll()
      expect(copiedList().slice(2)).toEqual(['국립국어원(2020), 『사전』.', '최지우(2020), 『책』.'])
    })

    it('모두 선택해 복사하거나 잘라낼 때는 담지 않고, 이 편집기에 붙이면 글만 되살아난다', async () => {
      open('글|')
      putSource(test.editor, book('책', { alwaysListed: true }))
      await copyAll()
      const all = copied!
      expect(all.getData('text/plain')).toContain('참고문헌')

      test.editor.commands.selectAll()
      expect(test.copy().getData('text/plain')).toBe('글')
      test.editor.commands.setTextSelection(2)
      test.paste(all)
      expect(test.lines().join('')).not.toContain('참고문헌')
    })

    it('설정에서 바꾼 모양으로 담는다', async () => {
      open('글|')
      for (const id of ['가', '나']) putSource(test.editor, book(id))
      test.cite(['가', '나'], 'parenthetical')
      setBibliographySettings(test.editor, {
        citation: { ...DEFAULT_BIBLIOGRAPHY_SETTINGS.citation, authorYearJoiner: ', ' },
        sourceTemplates: { book: '{저자}. {연도}. <{제목}>.' },
      })
      await copyAll()
      expect(copied!.getData('text/plain').split('\r\n')).toEqual([
        '글(최지우, 2020a, 2020b)',
        '',
        '참고문헌',
        '최지우. 2020a. <가>.',
        '최지우. 2020b. <나>.',
      ])
      expect(copied!.getData('text/html')).toContain('&lt;가&gt;')
    })
  })

  it.each([
    ['브라우저가 거절하면', () => false],
    ['이벤트 없이 끝나면', () => true],
    [
      '오류가 나면',
      () => {
        throw new Error()
      },
    ],
  ])('%s 복사했다고 하지 않고 알린다', async (_name, execCommand) => {
    open('하나|')
    document.execCommand = execCommand
    await copyAll()
    expect(status()).toBe('')
    expect(test.question()).toContain('복사하지 못했습니다')
    test.answer('확인')
    expect(document.activeElement).toBe(test.dom)
  })

  it('조합 중이던 글자까지 복사한다', async () => {
    open('(1) |')
    const composition = test.compose('밥')
    // 브라우저는 초점을 잃을 때 조합 중이던 글자를 확정한다.
    test.dom.addEventListener('blur', () => composition.end(), { once: true })
    await copyAll()
    await vi.advanceTimersByTimeAsync(50)
    expect(copied?.getData('text/plain')).toBe('\t(1)\t밥')
  })
})
