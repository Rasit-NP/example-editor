import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browserFiles } from './browserFiles'
import type { FileErrorReason } from './fileAccess'

/** Chrome의 파일 핸들처럼, `close`가 끝나야 파일의 내용이 바뀐다. */
class FakeHandle {
  readonly kind = 'file'
  readonly name = '논문.yemun'
  bytes: Uint8Array<ArrayBuffer> = new TextEncoder().encode('원래 글')
  readonly aborted = vi.fn()
  writeError: Error | null = null
  closeError: Error | null = null
  requestPermission = vi.fn(async (): Promise<PermissionState> => 'granted')

  getFile = async () => ({ arrayBuffer: async () => this.bytes.buffer, lastModified: 1000 })

  createWritable = async () => {
    let written = ''
    return {
      write: async (text: string) => {
        if (this.writeError) throw this.writeError
        written += text
      },
      close: async () => {
        if (this.closeError) throw this.closeError
        this.bytes = new TextEncoder().encode(written)
      },
      abort: async () => {
        this.aborted()
        throw new TypeError('이미 멈췄습니다.')
      },
    }
  }
}

let handle: FakeHandle

beforeEach(() => {
  handle = new FakeHandle()
})

afterEach(() => {
  delete window.showOpenFilePicker
  delete window.showSaveFilePicker
})

const fail = (name: string) => () => Promise.reject(new DOMException('', name))
const reason = (expected: FileErrorReason) => ({ reason: expected })

describe('파일 고르기', () => {
  it('사용자가 그만두면 null이다', async () => {
    window.showOpenFilePicker = fail('AbortError')
    window.showSaveFilePicker = fail('AbortError')
    expect(await browserFiles.chooseToOpen()).toBeNull()
    expect(await browserFiles.chooseToSave('새 문서.yemun')).toBeNull()
  })

  it('저장할 때는 이름을 제안하고, 쓰던 파일이 있는 폴더에서 시작한다', async () => {
    const pick = vi.fn(async () => handle as unknown as FileSystemFileHandle)
    window.showSaveFilePicker = pick
    expect(await browserFiles.chooseToSave('논문.yemun', handle)).toBe(handle)
    expect(pick).toHaveBeenCalledWith(
      expect.objectContaining({ suggestedName: '논문.yemun', startIn: handle }),
    )
  })

  it('기능이 없는 브라우저나 막힌 경우에는 까닭을 알린다', async () => {
    await expect(browserFiles.chooseToOpen()).rejects.toMatchObject(reason('unsupported'))
    window.showOpenFilePicker = fail('SecurityError')
    await expect(browserFiles.chooseToOpen()).rejects.toMatchObject(reason('blocked'))
  })
})

describe('읽고 쓰기', () => {
  it('쓴 글을 그대로 읽는다', async () => {
    await browserFiles.write(handle, '새 글')
    expect(await browserFiles.read(handle)).toEqual({ text: '새 글', modifiedAt: new Date(1000) })
    expect(handle.aborted).not.toHaveBeenCalled()
  })

  it('UTF-8이 아니면 글자를 바꾸어 읽지 않고 null로 알린다', async () => {
    handle.bytes = new Uint8Array([0x7b, 0xff, 0x7d])
    expect((await browserFiles.read(handle)).text).toBeNull()
  })

  it.each(['writeError', 'closeError'] as const)(
    '%s가 나면 쓰던 것을 버리고 원래 내용을 남긴다',
    async (kind) => {
      handle[kind] = new DOMException('', 'QuotaExceededError')
      await expect(browserFiles.write(handle, '새 글')).rejects.toMatchObject(reason('full'))
      expect(handle.aborted).toHaveBeenCalled()
      expect((await browserFiles.read(handle)).text).toBe('원래 글')
    },
  )

  it('저장을 마무리하다가 브라우저가 막은 것은 사용자가 그만둔 것으로 보지 않는다', async () => {
    handle.closeError = new DOMException('', 'AbortError')
    await expect(browserFiles.write(handle, '새 글')).rejects.toMatchObject(reason('unknown'))
  })

  it('파일이 없으면 까닭을 알린다', async () => {
    handle.getFile = fail('NotFoundError')
    await expect(browserFiles.read(handle)).rejects.toMatchObject(reason('notFound'))
  })

  it('쓰기 허용을 그만둔 것과 막혀 있는 것을 구별한다', async () => {
    expect(await browserFiles.requestWrite(handle)).toBe(true)
    expect(handle.requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' })
    handle.requestPermission.mockResolvedValueOnce('prompt')
    expect(await browserFiles.requestWrite(handle)).toBe(false)
    handle.requestPermission.mockResolvedValueOnce('denied')
    await expect(browserFiles.requestWrite(handle)).rejects.toMatchObject(reason('blocked'))
  })
})
