import { describe, expect, it } from 'vitest'
import { findLineCenters } from './lineCenters'

const box = (top: number, height = 21) => ({ top, bottom: top + height })

describe('findLineCenters', () => {
  it('글이 없으면 줄도 없다', () => {
    expect(findLineCenters([])).toEqual([])
  })

  it('줄마다 세로 가운데의 자리를 위에서부터 돌려준다', () => {
    expect(findLineCenters([box(0, 20), box(27, 20), box(54, 20)])).toEqual([10, 37, 64])
  })

  it('한 줄에 놓인 여러 조각은 한 줄로 센다', () => {
    expect(findLineCenters([box(0, 20), box(0, 20), box(27, 20)])).toEqual([10, 37])
  })

  it('굵은 글이나 참조의 높이와 자리가 조금 달라도 한 줄로 센다', () => {
    expect(findLineCenters([box(3), box(1, 25), box(4, 18), box(30.2), box(28, 25)])).toHaveLength(2)
  })

  it('여러 줄에 걸친 굵은 글의 조각이 줄 순서와 다르게 나와도 줄마다 한 번만 센다', () => {
    // Chrome은 굵은 글을 감싼 요소의 자리를 모두 준 다음에 그 안의 글의 자리를 다시 준다.
    const rows = [0, 27.2, 54.4]
    expect(findLineCenters([...rows, ...rows].map((top) => box(top, 20)))).toEqual([10, 37.2, 64.4])
  })

  it('높이가 없는 조각은 줄로 세지 않는다', () => {
    expect(findLineCenters([box(0, 20), box(17, 0), box(40, 0)])).toEqual([10])
  })
})
