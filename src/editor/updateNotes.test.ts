import { describe, expect, it } from 'vitest'
import { UPDATE_NOTES, compareVersions, parseUpdateNotes } from './updateNotes'

describe('알림 파일', () => {
  it('저장소의 알림 파일을 읽을 수 있고 1.1.0에 조사 자동 맞춤이 있다', () => {
    expect(UPDATE_NOTES.length).toBeGreaterThan(0)
    const note = UPDATE_NOTES.find(({ version }) => version === '1.1.0')!
    expect(note.items.join(' ')).toContain('조사')
    // 실사용자에게 그대로 보이는 글은 "~니다."로 끝난다.
    for (const { items } of UPDATE_NOTES) {
      for (const item of items) expect(item).toMatch(/니다\.$/)
    }
  })

  it('고침만 한 1.4.2와 1.4.1도 있다', () => {
    const versions = UPDATE_NOTES.map(({ version }) => version)
    const expected = ['1.4.2', '1.4.1', '1.4.0', '1.3.0', '1.2.0', '1.1.0']
    expect(versions.slice(-expected.length)).toEqual(expected)
  })

  it('1.4.0에 패널, 인용, 전체 복사, 설정이 있다', () => {
    const note = UPDATE_NOTES.find(({ version }) => version === '1.4.0')!
    const text = note.items.join(' ')
    for (const part of ['[참고문헌]', 'Ctrl+Shift+K', '[전체 복사]', '[설정]']) {
      expect(text).toContain(part)
    }
  })

  it('1.3.0에 줄 번호가 있다', () => {
    const note = UPDATE_NOTES.find(({ version }) => version === '1.3.0')!
    expect(note.items.join()).toContain('줄 번호')
  })

  it('1.2.0에 묶음·범위 참조와 참조 고치기가 있다', () => {
    const note = UPDATE_NOTES.find(({ version }) => version === '1.2.0')!
    const text = note.items.join(' ')
    expect(text).toContain('(3)~(5)')
    expect(text).toContain('Ctrl+K')
    expect(text).toContain('[설정]')
  })

  it('설명은 건너뛰고 최신 버전부터 늘어놓는다', () => {
    const text = [
      '# 설명',
      '아무 글',
      '- 설명의 목록',
      '',
      '## 1.2.0',
      '- 둘째',
      '',
      '## 1.10.0',
      '- 셋째',
      '- 넷째',
      '## 1.1.0',
      '- 첫째',
    ].join('\r\n')
    expect(parseUpdateNotes(text)).toEqual([
      { version: '1.10.0', items: ['셋째', '넷째'] },
      { version: '1.2.0', items: ['둘째'] },
      { version: '1.1.0', items: ['첫째'] },
    ])
  })

  it.each([
    ['버전이 틀리면', '## v1.1\n- 글'],
    ['목록이 아닌 줄이 있으면', '## 1.1.0\n글'],
    ['바뀐 것이 없으면', '## 1.1.0\n'],
  ])('%s 오류다', (_name, text) => {
    expect(() => parseUpdateNotes(text)).toThrow()
  })

  it('버전을 자리마다 숫자로 비교한다', () => {
    expect(compareVersions('1.10.0', '1.9.9')).toBeGreaterThan(0)
    expect(compareVersions('1.1.0', '1.1.0')).toBe(0)
    expect(compareVersions('1.0.1', '1.1.0')).toBeLessThan(0)
  })
})
