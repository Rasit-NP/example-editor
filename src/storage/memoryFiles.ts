import { FileError, type FileAccess, type FileErrorReason, type FileRef } from './fileAccess'

/** 테스트에서 PC의 파일과 선택 창을 대신한다. 파일 이름이 같으면 같은 파일이다. */
export class MemoryFiles implements FileAccess {
  readonly contents = new Map<string, string | null>()
  /** 선택 창에서 고를 이름. null이면 그만둔다. */
  choice: string | null = null
  permission: 'granted' | 'cancelled' | 'blocked' = 'granted'
  writeError: FileErrorReason | null = null
  /** 부른 일을 순서대로 적는다. */
  readonly calls: string[] = []
  /** 파일을 읽거나 쓰기 직전에 부른다. 그사이에 일어나는 일을 흉내 낸다. */
  beforeRead: (() => void | Promise<void>) | null = null
  beforeWrite: (() => void | Promise<void>) | null = null

  chooseToOpen = async () => {
    this.calls.push('chooseToOpen')
    return this.choice === null ? null : { name: this.choice }
  }

  chooseToSave = async (suggestedName: string) => {
    this.calls.push(`chooseToSave ${suggestedName}`)
    if (this.choice === null) return null
    // Chrome은 저장할 파일을 고르면 바로 비운다.
    this.contents.set(this.choice, '')
    return { name: this.choice }
  }

  requestWrite = async () => {
    this.calls.push('requestWrite')
    if (this.permission === 'blocked') throw new FileError('blocked')
    return this.permission === 'granted'
  }

  read = async ({ name }: FileRef) => {
    this.calls.push(`read ${name}`)
    await this.beforeRead?.()
    const text = this.contents.get(name)
    if (text === undefined) throw new FileError('notFound')
    return { text, modifiedAt: new Date(2026, 0, 2, 3, 4) }
  }

  write = async ({ name }: FileRef, text: string) => {
    this.calls.push(`write ${name}`)
    await this.beforeWrite?.()
    if (this.writeError) throw new FileError(this.writeError)
    this.contents.set(name, text)
  }

  isSame = async (a: FileRef, b: FileRef) => a.name === b.name
}
