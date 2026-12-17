import { undoDepth } from '@tiptap/pm/history'
import { afterEach, describe, expect, it } from 'vitest'
import { TestClipboard, TestEditor } from './testEditor'

let test: TestEditor

function open(...lines: string[]) {
  test = new TestEditor(...lines)
}

afterEach(() => test.destroy())

const withoutCursor = (line: string) => line.replaceAll('|', '')

/**
 * 동작한 결과를 확인한다. 실행 취소 한 번으로 되돌아오는지, 다시 실행해도 id와 참조가 같은지,
 * id가 모두 다르고 문서 구조가 올바른지도 함께 본다.
 */
function expectAction(action: () => void, ...after: string[]) {
  const before = test.lines()
  const { doc } = test.editor.state
  const depth = undoDepth(test.editor.state)

  action()
  expect(test.lines()).toEqual(after)
  expectSound()
  expect(undoDepth(test.editor.state)).toBe(depth + 1)
  const docAfter = test.editor.state.doc

  test.undo()
  expect(test.editor.state.doc.eq(doc)).toBe(true)
  expect(test.lines().map(withoutCursor)).toEqual(before.map(withoutCursor))
  test.redo()
  expect(test.editor.state.doc.eq(docAfter)).toBe(true)
  expect(test.lines().map(withoutCursor)).toEqual(after.map(withoutCursor))
}

function expectSound() {
  const ids = test.ids()
  expect(ids.every((id) => typeof id === 'string' && id !== '')).toBe(true)
  expect(new Set(ids).size).toBe(ids.length)
  expect(() => test.editor.state.doc.check()).not.toThrow()
}

/** 문서 순서대로 늘어놓은 참조의 대상 */
function targets(): string[] {
  const found: string[] = []
  test.editor.state.doc.descendants((node) => {
    if (node.type.name === 'reference') found.push(...node.attrs.targetIds)
  })
  return found
}

describe('예문 잘라내서 붙이기', () => {
  it('(1)을 (2) 아래로 옮기면 예문과 하위 예문을 가리키던 참조가 따라간다', () => {
    open('[(1)], [(1가)]|', '(1) 하나', '가. 둘', '(2) 셋')
    const [first, sub, second] = test.ids()
    test.click('(1)')
    let clipboard = new TestClipboard()
    expectAction(
      () => {
        clipboard = test.cut()
      },
      '[(??)], [(??)]|',
      '(1) 셋',
    )
    test.putCursor('셋')
    expectAction(
      () => test.paste(clipboard),
      '[(2)], [(2가)]',
      '(1) 셋',
      '(2) 하나',
      '가. 둘|',
    )
    expect(test.ids()).toEqual([second, first, sub])
  })

  it('한 번 잘라낸 것을 두 번 붙이면 첫 번째는 이동, 두 번째는 복제다', () => {
    open('[(1)]|', '(1) 하나', '(2) 둘')
    const [first, second] = test.ids()
    test.click('(1)')
    const clipboard = test.cut()
    test.putCursor('둘')
    test.paste(clipboard)
    expectAction(() => test.paste(clipboard), '[(2)]', '(1) 둘', '(2) 하나', '(3) 하나|')
    expect(test.ids().slice(0, 2)).toEqual([second, first])
  })

  it('잘라낸 뒤 실행 취소하고 붙이면 복제다', () => {
    open('[(1)]|', '(1) 하나', '(2) 둘')
    const ids = test.ids()
    test.click('(1)')
    const clipboard = test.cut()
    test.undo()
    test.putCursor('둘')
    expectAction(() => test.paste(clipboard), '[(1)]', '(1) 하나', '(2) 둘', '(3) 하나|')
    expect(test.ids().slice(0, 2)).toEqual(ids)
  })

  it('잘라낸 자리에 바로 붙이면 제자리로 돌아온다', () => {
    open('(1) 하나|', '(2) 둘', '가. 셋', '문단')
    const { doc } = test.editor.state
    test.click('(2)')
    test.paste(test.cut())
    expect(test.editor.state.doc.eq(doc)).toBe(true)
  })

  it('하나뿐인 예문을 잘라내면 빈 문단이 남고, 붙이면 그 문단을 대신한다', () => {
    open('(1) 하나|', '가. 둘')
    const ids = test.ids()
    test.click('(1)')
    const clipboard = test.cut()
    expect(test.lines()).toEqual(['|'])
    test.paste(clipboard)
    expect(test.lines()).toEqual(['(1) 하나', '가. 둘|'])
    expect(test.ids()).toEqual(ids)
  })

  it('앞뒤의 입력과 따로 실행 취소된다', () => {
    open('문단|', '(1) 하나')
    test.type('앞')
    test.click('(1)')
    const clipboard = test.cut()
    test.type('뒤')
    test.paste(clipboard)
    test.type('끝')
    expect(test.lines()).toEqual(['문단앞뒤', '(1) 하나끝|'])
    const history = [
      ['문단앞뒤', '(1) 하나'],
      ['문단앞뒤'],
      ['문단앞'],
      ['문단앞', '(1) 하나'],
      ['문단', '(1) 하나'],
    ]
    for (const lines of history) {
      test.undo()
      expect(test.lines().map(withoutCursor)).toEqual(lines)
    }
  })
})

describe('예문 복사해서 붙이기', () => {
  it('원본보다 앞에 붙여도 기존 참조는 원본을 가리킨다', () => {
    open('문단|', '(1) 하나', '가. 둘', '[(1)], [(1가)]')
    const ids = test.ids()
    test.click('(1)')
    const clipboard = test.copy()
    test.putCursor('문단')
    expectAction(
      () => test.paste(clipboard),
      '문단',
      '(1) 하나',
      '가. 둘|',
      '(2) 하나',
      '가. 둘',
      '[(2)], [(2가)]',
    )
    expect(test.ids().slice(2)).toEqual(ids)
  })

  it('사본 안의 참조는 함께 복사한 대상의 사본을 가리킨다', () => {
    open('(1) 하나|', '가. 둘', '나. [(1가)]와 [(1)]')
    test.click('(1)')
    const clipboard = test.copy()
    expectAction(
      () => test.paste(clipboard),
      '(1) 하나',
      '가. 둘',
      '나. [(1가)]와 [(1)]',
      '(2) 하나',
      '가. 둘',
      '나. [(2가)]와 [(2)]|',
    )
  })

  it('함께 복사하지 않은 대상을 가리키는 참조는 그대로다', () => {
    open('(1) 하나|', '(2) [(1)], [(3)]', '(3) 셋')
    test.click('(2)')
    const clipboard = test.copy()
    expectAction(
      () => test.paste(clipboard),
      '(1) 하나',
      '(2) [(1)], [(4)]',
      '(3) [(1)], [(4)]|',
      '(4) 셋',
    )
  })

  it('선택한 채 거듭 붙이면 선택한 예문을 지우지 않고 바로 아래에 이어서 넣는다', () => {
    open('(1) 하나|', '가. 둘', '(2) 셋')
    test.click('(1)')
    const clipboard = test.copy()
    expectAction(
      () => test.paste(clipboard),
      '(1) 하나',
      '가. 둘',
      '(2) 하나',
      '가. 둘|',
      '(3) 셋',
    )
    expectAction(
      () => test.paste(clipboard),
      '(1) 하나',
      '가. 둘',
      '(2) 하나',
      '가. 둘',
      '(3) 하나',
      '가. 둘|',
      '(4) 셋',
    )
  })

  it('서식과 줄바꿈을 지킨다', () => {
    open('(1) |하나/둘|', '(2) 셋')
    test.editor.commands.toggleBold()
    test.click('(1)')
    const clipboard = test.copy()
    test.putCursor('셋')
    test.paste(clipboard)
    expect(test.lines()).toEqual(['(1) 하나/둘', '(2) 셋', '(3) 하나/둘|'])
    expect(test.dom.querySelectorAll('strong')).toHaveLength(2)
  })

  it('복사는 문서와 선택을 바꾸지 않는다', () => {
    open('(1) 하나|')
    const { doc } = test.editor.state
    test.click('(1)')
    test.copy()
    expect(test.editor.state.doc).toBe(doc)
    expect(test.selected()).toBe('(1)')
  })
})

describe('편집기 밖으로 복사하기', () => {
  const DOCUMENT = ['본문 [(2나)]는 글', '(1) 하나', '(2) ', '가. 둘 [(1)]', '나. 셋', '(3) 넷']

  /** 일반 텍스트를 돌려준다. HTML에도 같은 글이 들어 있는지 함께 본다. */
  function read(clipboard: TestClipboard): string {
    const text = clipboard.getData('text/plain')
    const html = new DOMParser().parseFromString(clipboard.getData('text/html'), 'text/html')
    const paragraphs = [...html.querySelectorAll('p')].map(({ textContent }) => textContent)
    expect(paragraphs.join('\r\n')).toBe(text)
    expect(html.body.textContent).toBe(paragraphs.join(''))
    return text
  }

  it('통째로 선택한 예문은 다시 매기지 않고 지금의 번호로 담는다', () => {
    open('|', ...DOCUMENT)
    test.click('(2)')
    expect(read(test.copy())).toBe('\t(2)\t가. 둘 (1)\r\n\t\t나. 셋')
    test.click('(3)')
    expect(read(test.copy())).toBe('\t(3)\t넷')
  })

  it('하위 예문 하나는 지금의 기호로 담는다', () => {
    open('|', ...DOCUMENT)
    test.click('나.')
    expect(read(test.copy())).toBe('\t\t나. 셋')
  })

  it('글의 일부만 선택하면 번호 없이 글만, 그 안의 참조는 글자로 담는다', () => {
    open('본문 |[(1가)]는| 글', '(1) ', '가. 하나')
    expect(read(test.copy())).toBe('(1가)는')
    open('(1) 하|나', '(2) 둘', '가. 셋|')
    expect(read(test.copy())).toBe('나\r\n\t(2)\t둘\r\n\t\t가. 셋')
    open('(1) |하나|')
    expect(read(test.copy())).toBe('하나')
    open('(1) ', '가. 하|나/둘|')
    expect(read(test.copy())).toBe('나\r\n둘')
  })

  it('참조 하나만 선택해도 글자로 담고, 오류 참조는 묻지 않고 (??)로 담는다', () => {
    open('|[(1)]|[(9)]', '(1) 하나')
    expect(read(test.copy())).toBe('(1)')
    test.editor.commands.setNodeSelection(2)
    expect(read(test.copy())).toBe('(??)')
    expect(test.dialog()).toBeNull()
  })

  it('잘라낼 때는 지우기 전의 번호로 담는다', () => {
    open('|', '(1) 하나', '가. [(1가)]와 [(2)]', '(2) 둘')
    test.click('(1)')
    expect(read(test.cut())).toBe('\t(1)\t하나\r\n\t\t가. (1가)와 (2)')
  })
})

describe('예문이 붙는 자리', () => {
  function copyExample(): TestClipboard {
    test.click('(1)')
    return test.copy()
  }

  it('문단의 가운데에 붙여도 나누지 않고 그 아래에 넣는다', () => {
    open('(1) 예문|', '문단', '끝')
    const clipboard = copyExample()
    test.putCursor('문단', 1)
    expectAction(() => test.paste(clipboard), '(1) 예문', '문단', '(2) 예문|', '끝')
  })

  it('빈 문단이면 그 문단을 대신한다', () => {
    open('(1) 예문|', '', '끝')
    const clipboard = copyExample()
    test.putCursor('')
    expectAction(() => test.paste(clipboard), '(1) 예문', '(2) 예문|', '끝')
  })

  it.each([
    ['커서가 있는 하위 예문', () => test.putCursor('둘')],
    ['선택한 하위 예문', () => test.click('가.')],
  ])('%s에 붙이면 그 예문 전체의 아래에 넣는다', (_name, goToSubExample) => {
    open('(1) 예문|', '(2) 하나', '가. 둘', '나. 셋', '(3) 넷')
    const clipboard = copyExample()
    goToSubExample()
    expectAction(
      () => test.paste(clipboard),
      '(1) 예문',
      '(2) 하나',
      '가. 둘',
      '나. 셋',
      '(3) 예문|',
      '(4) 넷',
    )
  })

  it('다른 예문의 글을 모두 끌어서 선택하고 붙이면 빈 예문을 남기지 않는다', () => {
    open('(1) 예문|', '(2) 하나', '(3) 둘')
    const clipboard = copyExample()
    test.editor.commands.setTextSelection({ from: 8, to: 10 })
    expect(test.lines()[1]).toBe('(2) |하나|')
    expectAction(() => test.paste(clipboard), '(1) 예문', '(2) 예문|', '(3) 둘')
  })
})

describe('하위 예문 붙이기', () => {
  it('잘라내서 다른 예문의 하위 예문에 붙이면 바로 다음에 들어가고 참조가 따라간다', () => {
    open('[(1가)]|', '(1) ', '가. 하나', '나. 둘', '(2) ', '가. 셋', '나. 넷')
    test.click('가.')
    const clipboard = test.cut()
    expect(test.lines()).toEqual(['[(??)]', '(1) |', '가. 둘', '(2) ', '가. 셋', '나. 넷'])
    test.putCursor('셋', 0)
    expectAction(
      () => test.paste(clipboard),
      '[(2나)]',
      '(1) ',
      '가. 둘',
      '(2) ',
      '가. 셋',
      '나. 하나|',
      '다. 넷',
    )
  })

  it('커서가 예문의 글에 있으면 마지막 하위 예문이 된다', () => {
    open('(1) ', '가. 하나|', '(2) 예문', '가. 둘')
    test.click('가.')
    const clipboard = test.copy()
    test.putCursor('예문', 0)
    expectAction(
      () => test.paste(clipboard),
      '(1) ',
      '가. 하나',
      '(2) 예문',
      '가. 둘',
      '나. 하나|',
    )
  })

  it('예문을 선택하고 붙이면 그 예문의 마지막 하위 예문이 된다', () => {
    open('(1) ', '가. 하나|', '(2) 예문')
    test.click('가.')
    const clipboard = test.cut()
    test.click('(2)')
    expectAction(() => test.paste(clipboard), '(1) ', '(2) 예문', '가. 하나|')
  })

  it('선택한 채 붙이면 바로 다음에 복제되고 참조는 원본을 가리킨다', () => {
    open('[(1가)]|', '(1) ', '가. 하나', '나. 둘')
    const id = test.ids()[1]
    test.click('가.')
    const clipboard = test.copy()
    expectAction(
      () => test.paste(clipboard),
      '[(1가)]',
      '(1) ',
      '가. 하나',
      '나. 하나|',
      '다. 둘',
    )
    expect(targets()).toEqual([id])
  })

  it('잘라내서 본문에 붙이면 새 예문이 되고 참조가 그 예문을 가리킨다', () => {
    open('[(1가)]|', '(1) 예문', '가. 하나', '(2) 둘', '문단')
    const sub = test.ids()[1]
    test.click('가.')
    const clipboard = test.cut()
    test.putCursor('문단')
    expectAction(
      () => test.paste(clipboard),
      '[(3)]',
      '(1) 예문',
      '(2) 둘',
      '문단',
      '(3) 하나|',
    )
    expect(test.ids().at(-1)).toBe(sub)
  })

  it('복사해서 본문에 붙이면 사본 안의 참조는 새 예문을, 기존 참조는 원본을 가리킨다', () => {
    open('[(1가)]와|', '(1) 예문', '가. 하나/[(1가)]', '')
    test.click('가.')
    const clipboard = test.copy()
    test.putCursor('')
    expectAction(
      () => test.paste(clipboard),
      '[(1가)]와',
      '(1) 예문',
      '가. 하나/[(1가)]',
      '(2) 하나/[(2)]|',
    )
  })
})

describe('끌어서 선택한 글', () => {
  it('예문의 글 처음부터 마지막 하위 예문 끝까지 잘라내서 붙이면 예문이 그대로 옮겨진다', () => {
    open('[(1)], [(1나)]', '(1) |하나', '가. 둘', '나. 셋|', '(2) 넷')
    const [first, a, b, second] = test.ids()
    let clipboard = new TestClipboard()
    expectAction(
      () => {
        clipboard = test.cut()
      },
      '[(??)], [(??)]|',
      '(1) 넷',
    )
    test.putCursor('넷')
    expectAction(
      () => test.paste(clipboard),
      '[(2)], [(2나)]',
      '(1) 넷',
      '(2) 하나',
      '가. 둘',
      '나. 셋|',
    )
    expect(test.ids()).toEqual([second, first, a, b])
  })

  it('글이 빈 예문도 처음부터 끝까지 선택하면 예문으로 본다', () => {
    open('(1) |', '가. 하나|', '(2) 둘')
    expectAction(() => test.cut(), '(1) |둘')
  })

  it('여러 예문에 걸치면 다 들어간 예문은 예문으로, 일부만 들어간 예문은 글만 붙는다', () => {
    open('(1) 하|나', '가. 둘', '(2) 셋', '가. 넷', '(3) 다|섯', '끝')
    const clipboard = test.copy()
    test.putCursor('끝')
    expectAction(
      () => test.paste(clipboard),
      '(1) 하나',
      '가. 둘',
      '(2) 셋',
      '가. 넷',
      '(3) 다섯',
      '끝',
      '나',
      '둘',
      '(4) 셋',
      '가. 넷',
      '다|',
    )
  })

  it('여러 예문에 걸쳐 잘라내면 다 들어간 것은 사라지고 나머지는 글만 줄어든다', () => {
    open('[(2)]', '(1) 하|나', '가. 둘', '(2) 셋', '가. 넷', '(3) 다|섯')
    const [first, , second, sub, third] = test.ids()
    let clipboard = new TestClipboard()
    expectAction(
      () => {
        clipboard = test.cut()
      },
      '[(??)]',
      '(1) 하|',
      '(2) 섯',
    )
    expect(test.ids()).toEqual([first, third])
    test.putCursor('섯')
    expectAction(
      () => test.paste(clipboard),
      '[(3)]',
      '(1) 하',
      '(2) 섯',
      '나',
      '둘',
      '(3) 셋',
      '가. 넷',
      '다|',
    )
    expect(test.ids().slice(2)).toEqual([second, sub])
  })

  it('본문과 예문이 섞인 것은 문서 순서를 지켜 커서가 있는 블록 아래에 들어간다', () => {
    open('|앞', '', '(1) 하나', '뒤|문단', '(2) 둘', '가. 셋')
    const clipboard = test.cut()
    expect(test.lines()).toEqual(['|문단', '(1) 둘', '가. 셋'])
    test.putCursor('셋')
    expectAction(
      () => test.paste(clipboard),
      '문단',
      '(1) 둘',
      '가. 셋',
      '앞',
      '',
      '(2) 하나',
      '뒤|',
    )
  })

  it('한 예문 안에서는 다 들어간 하위 예문만 하위 예문으로 붙는다', () => {
    open('[(1나)]', '(1) ', '가. 하|나', '나. 둘', '다. 셋|', '(2) ', '가. 넷')
    const clipboard = test.cut()
    expect(test.lines()).toEqual(['[(??)]', '(1) ', '가. 하|', '(2) ', '가. 넷'])
    test.putCursor('넷')
    expectAction(
      () => test.paste(clipboard),
      '[(2다)]',
      '(1) ',
      '가. 하',
      '(2) ',
      '가. 넷',
      '나. 나',
      '다. 둘',
      '라. 셋|',
    )
  })

  it('하위 예문 여러 개를 본문에 붙이면 저마다 새 예문이 된다', () => {
    open('(1) 예문', '가. |하나', '나. 둘|', '문단')
    const clipboard = test.copy()
    test.putCursor('문단')
    expectAction(
      () => test.paste(clipboard),
      '(1) 예문',
      '가. 하나',
      '나. 둘',
      '문단',
      '(2) 하나',
      '(3) 둘|',
    )
  })

  it('다음 줄의 맨 앞까지 선택해도 다음 예문을 건드리지 않는다', () => {
    open('(1) |하나', '가. 둘', '(2) |셋')
    const clipboard = test.cut()
    expect(test.lines()).toEqual(['(1) |셋'])
    expectAction(() => test.paste(clipboard), '(1) 셋', '(2) 하나', '가. 둘|')
  })

  it('줄 끝에서 다음 줄의 맨 앞까지만 선택해 잘라내도 줄이 합쳐지지 않는다', () => {
    open('(1) 하나|', '(2) |둘')
    const { doc } = test.editor.state
    test.paste(test.cut())
    expect(test.editor.state.doc.eq(doc)).toBe(true)
  })

  it('전체를 선택해 복사하면 빈 예문 없이 모두 복제된다', () => {
    open('[(1가)]|', '(1) 하나', '가. 둘', '끝')
    test.editor.commands.selectAll()
    const clipboard = test.copy()
    test.putCursor('끝')
    expectAction(
      () => test.paste(clipboard),
      '[(1가)]',
      '(1) 하나',
      '가. 둘',
      '끝',
      '[(2가)]',
      '(2) 하나',
      '가. 둘',
      '끝|',
    )
  })

  it('전체를 선택해 잘라내고 붙이면 문서가 그대로 돌아온다', () => {
    open('[(1가)]|', '(1) 하나', '가. 둘', '', '(2) 셋')
    const { doc } = test.editor.state
    test.editor.commands.selectAll()
    const clipboard = test.cut()
    expect(test.lines()).toEqual(['|'])
    test.paste(clipboard)
    expect(test.editor.state.doc.eq(doc)).toBe(true)
  })

  it('전체를 선택한 채 붙이면 id를 지켜 제자리에 들어간다', () => {
    open('(1) 하나|', '가. [(1)]')
    const { doc } = test.editor.state
    test.editor.commands.selectAll()
    test.paste(test.copy())
    expect(test.editor.state.doc.eq(doc)).toBe(true)
  })
})

describe('글만 붙이기', () => {
  it.each([
    ['예문의 글', ['(1) |하나|', '문단'], ['(1) 하나', '문단하나|']],
    ['하위 예문의 글', ['(1) ', '가. |하나|', '문단'], ['(1) ', '가. 하나', '문단하나|']],
    ['글의 일부와 참조', ['(1) 하|나[(1)]|', '문단'], ['(1) 하나[(1)]', '문단나[(1)]|']],
  ])('%s만 끌어서 선택하면 커서 자리에 글만 들어간다', (_name, before, after) => {
    open(...before)
    const clipboard = test.copy()
    test.putCursor('문단')
    expectAction(() => test.paste(clipboard), ...after)
  })

  it('예문의 글만 잘라내면 번호가 남는다', () => {
    open('(1) |하나|', '(2) 둘')
    expectAction(() => test.cut(), '(1) |', '(2) 둘')
  })

  it('선택한 글 위에 붙이면 그 글을 대신한다', () => {
    open('(1) |하나|', '가. 둘')
    const clipboard = test.copy()
    test.editor.commands.setTextSelection({ from: 6, to: 7 })
    expect(test.lines()[1]).toBe('가. |둘|')
    expectAction(() => test.paste(clipboard), '(1) 하나', '가. 하나|')
  })

  it('예문 안의 줄바꿈은 예문에서는 남고, 본문에서는 문단으로 나뉜다', () => {
    open('(1) |하나/둘|', '가. 앞뒤', '문단')
    const clipboard = test.copy()
    test.putCursor('앞뒤', 1)
    expectAction(() => test.paste(clipboard), '(1) 하나/둘', '가. 앞하나/둘|뒤', '문단')
    test.putCursor('문단', 1)
    expectAction(
      () => test.paste(clipboard),
      '(1) 하나/둘',
      '가. 앞하나/둘뒤',
      '문하나',
      '둘|단',
    )
  })

  it('여러 줄에서 일부만 선택한 글은 자리에 따라 나뉘고 서식과 참조를 지킨다', () => {
    open('(1) 가|나', '(2) 다[(1)]|마', '(3) 예문', '가. 하위', '문단')
    test.editor.commands.toggleBold()
    const clipboard = test.copy()

    test.putCursor('예문')
    expectAction(
      () => test.paste(clipboard),
      '(1) 가나',
      '(2) 다[(1)]마',
      '(3) 예문나/다[(1)]|',
      '가. 하위',
      '문단',
    )
    test.putCursor('하위')
    test.paste(clipboard)
    expect(test.lines().slice(3)).toEqual(['가. 하위나', '나. 다[(1)]|', '문단'])
    test.putCursor('문단')
    test.paste(clipboard)
    expect(test.lines().slice(5)).toEqual(['문단나', '다[(1)]|'])
    const bold = [...test.dom.querySelectorAll('strong')].map(({ textContent }) => textContent)
    expect(bold).toEqual(Array.from({ length: 4 }, () => ['나', '다(1)']).flat())
    expectSound()
  })

  it('본문만 여러 문단 잘라내서 붙이면 사이의 빈 문단도 남는다', () => {
    open('|하나', '', '둘|', '(1) 예문', '끝')
    const clipboard = test.cut()
    test.putCursor('끝')
    test.paste(clipboard)
    expect(test.lines()).toEqual(['', '(1) 예문', '끝하나', '', '둘|'])
  })
})

describe('편집기 밖의 글', () => {
  const LINES = '하나\r\n\r\n둘\n   \n셋\n'

  it('빈 하위 예문에 붙이면 줄마다 하위 예문이 되고, 원래 있던 것은 id를 지킨다', () => {
    open('(1) 예문', '가. |', '나. 끝')
    const ids = test.ids()
    expectAction(
      () => test.paste(LINES),
      '(1) 예문',
      '가. 하나',
      '나. 둘',
      '다. 셋|',
      '라. 끝',
    )
    expect(test.ids()[1]).toBe(ids[1])
  })

  it('하위 예문의 가운데에 붙이면 앞뒤의 글을 첫 줄과 마지막 줄에 잇는다', () => {
    open('(1) ', '가. 앞|뒤')
    expectAction(() => test.paste(LINES), '(1) ', '가. 앞하나', '나. 둘', '다. 셋|뒤')
  })

  it('하위 예문의 맨 앞에 붙이면 원래 글이 id를 지킨다', () => {
    open('[(1가)]', '(1) ', '가. |원래')
    expectAction(
      () => test.paste(LINES),
      '[(1다)]',
      '(1) ',
      '가. 하나',
      '나. 둘',
      '다. 셋|원래',
    )
  })

  it('예문의 글에 붙이면 같은 예문 안의 줄바꿈이 된다', () => {
    open('(1) 앞|뒤', '가. 끝')
    expectAction(() => test.paste(LINES), '(1) 앞하나/둘/셋|뒤', '가. 끝')
  })

  it('본문에 붙이면 줄마다 문단이 된다', () => {
    open('앞|뒤', '(1) 끝')
    expectAction(() => test.paste(LINES), '앞하나', '둘', '셋|뒤', '(1) 끝')
  })

  it('하위 예문을 선택하고 붙이면 그 다음에 줄마다 하위 예문을 넣는다', () => {
    open('(1) 예문|', '가. 처음', '나. 끝')
    test.click('가.')
    expectAction(
      () => test.paste(LINES),
      '(1) 예문',
      '가. 처음',
      '나. 하나',
      '다. 둘',
      '라. 셋|',
      '마. 끝',
    )
  })

  it('예문을 선택하고 붙이면 그 아래에 줄마다 문단을 넣는다', () => {
    open('(1) 예문|', '가. 처음', '(2) 끝')
    test.click('(1)')
    expectAction(() => test.paste('하나\n둘'), '(1) 예문', '가. 처음', '하나', '둘|', '(2) 끝')
  })

  it('서식과 다른 편집기의 구조를 버리고 글만 받는다', () => {
    open('문단|')
    const html = '<div data-type="example" data-id="x" data-pm-slice="0 0 []"><b>굵은</b> 글</div>'
    test.paste(new TestClipboard({ 'text/plain': '굵은 글', 'text/html': html }))
    expect(test.lines()).toEqual(['문단굵은 글|'])
    expect(test.dom.querySelector('strong, .example')).toBeNull()
  })

  it('번호나 기호처럼 보이는 글과 비문 표시는 글자 그대로 둔다', () => {
    open('|')
    test.paste('(1) *철수가\n가.\t**밥이**')
    expect(test.lines()).toEqual(['(1) *철수가', '가.\t**밥이**|'])
    expect(test.ids()).toEqual([])
  })

  it('한 줄이면 빈칸도 그대로 넣고, 빈 줄뿐이면 아무것도 하지 않는다', () => {
    open('앞|뒤')
    test.paste(' ')
    expect(test.lines()).toEqual(['앞 |뒤'])
    const { doc } = test.editor.state
    test.paste('\n \n')
    test.paste('')
    expect(test.editor.state.doc).toBe(doc)
  })

  it('커서 자리의 서식을 이어받는다', () => {
    open('|굵게|')
    test.editor.commands.toggleBold()
    test.putCursor('굵게', 1)
    test.paste('글')
    expect(test.editor.getHTML()).toBe('<p><strong>굵글게</strong></p>')
  })

  it('이 편집기에서 복사한 것도 글만 붙이면 외부의 글과 같아서 번호가 글자로 들어간다', () => {
    open('(1) 하나|', '가. 둘', '문단')
    test.click('(1)')
    const plain = test.copy().getData('text/plain')
    test.putCursor('문단')
    test.paste(plain)
    expect(test.lines()).toEqual(['(1) 하나', '가. 둘', '문단\t(1)\t하나', '\t\t가. 둘|'])
    expect(test.ids()).toHaveLength(2)
  })

  it('이 편집기의 표시가 있어도 내용이 잘못되었으면 글만 받는다', () => {
    open('|')
    const contents = ['{', '{}', '[{"type":"example"}]', '[{"type":"text","text":"가"}]']
    for (const content of contents) {
      const meta = document.createElement('meta')
      meta.name = 'example-editor'
      meta.content = content
      test.paste(new TestClipboard({ 'text/html': meta.outerHTML, 'text/plain': '글' }))
    }
    expect(test.lines()).toEqual(['글글글글|'])
  })
})

describe('한글 조합 중에 붙이기', () => {
  it('조합하던 글자를 확정한 다음에 넣는다', async () => {
    open('(1) |')
    const composition = test.compose('밥')
    // 브라우저는 초점을 잃을 때 조합 중이던 글자를 확정한다.
    test.dom.addEventListener('blur', () => composition.end(), { once: true })
    test.paste('하나\n둘')
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(test.lines()).toEqual(['(1) 밥하나/둘|'])
    expect(document.activeElement).toBe(test.dom)
  })
})

describe('끌어서 놓기', () => {
  function drop(...args: Parameters<TestEditor['drop']>) {
    expect(test.drop(...args).defaultPrevented).toBe(true)
    expect(test.editor.view.dragging).toBeNull()
  }

  it('다 들어간 예문을 끌어 놓으면 예문이 옮겨지고 참조가 따라간다', () => {
    open('[(1)]', '(1) |하나', '가. 둘|', '(2) 셋')
    const [first, sub, second] = test.ids()
    expectAction(() => drop('셋', 1), '[(2)]', '(1) 셋', '(2) 하나', '가. 둘|')
    expect(test.ids()).toEqual([second, first, sub])
  })

  it('Ctrl을 누르고 놓으면 복제된다', () => {
    open('[(1)]', '(1) |하나', '가. 둘|', '(2) 셋')
    const ids = test.ids()
    expectAction(
      () => drop('셋', 1, undefined, { ctrlKey: true }),
      '[(1)]',
      '(1) 하나',
      '가. 둘',
      '(2) 셋',
      '(3) 하나',
      '가. 둘|',
    )
    expect(test.ids().slice(0, 3)).toEqual(ids)
  })

  it('예문의 글만 끌면 글만 옮겨진다', () => {
    open('(1) |하나|', '문단')
    expectAction(() => drop('문단', 1), '(1) ', '문하나|단')
  })

  it('선택한 글 안에 놓으면 바뀌지 않는다', () => {
    open('(1) |하나', '가. 둘|', '(2) 셋')
    const { doc } = test.editor.state
    drop('둘', 0)
    expect(test.editor.state.doc).toBe(doc)
  })

  it('밖에서 온 여러 줄은 놓은 자리에 따라 나뉜다', () => {
    open('|문단', '(1) 예문', '가. ')
    expectAction(() => drop('', 0, '하나\n\n둘'), '문단', '(1) 예문', '가. 하나', '나. 둘|')
    expectAction(
      () => drop('예문', 2, '셋\n넷'),
      '문단',
      '(1) 예문셋/넷|',
      '가. 하나',
      '나. 둘',
    )
  })
})

it('예문 500개를 전체 복사해서 붙여도 느리지 않고 id가 겹치지 않는다', () => {
  const examples = Array.from({ length: 500 }, (_, i) => [
    `(${i + 1}) 예문 [(${i + 1}가)]`,
    '가. 하위',
    '나. 예문',
  ])
  open('|', ...examples.flat(), '끝')
  test.editor.commands.selectAll()
  const clipboard = test.copy()
  test.putCursor('끝')
  const start = performance.now()
  test.paste(clipboard)
  // jsdom은 브라우저보다 느리므로 넉넉하게 잡는다. 크기의 제곱으로 느려지는 것을 걸러 낸다.
  expect(performance.now() - start).toBeLessThan(3000)
  expect(test.ids()).toHaveLength(3000)
  expectSound()
  expect(new Set(targets()).size).toBe(1000)
})
