/** 사용자가 고른 파일 하나. 안에 무엇이 들었는지는 `FileAccess`의 구현만 안다. */
export interface FileRef {
  readonly name: string
}

export interface FileContents {
  /** 파일에 든 글. 글로 읽을 수 없는 파일이면 null이다. */
  text: string | null
  modifiedAt: Date
}

/**
 * 사용자의 PC에 있는 파일을 고르고 읽고 쓰는 방법.
 * 실행 파일로 포장할 때는 이 구현만 바꾼다. 실패하면 모두 `FileError`를 던진다.
 */
export interface FileAccess {
  /** 열 파일을 고르게 한다. 사용자가 그만두면 null이다. */
  chooseToOpen: () => Promise<FileRef | null>
  /**
   * 저장할 위치와 이름을 고르게 한다. 사용자가 그만두면 null이다.
   * 이미 있는 파일을 고르면 덮어쓸지 묻는 것까지 맡는다. 고른 파일은 이때 이미 비워졌을 수 있다.
   * `current`가 있으면 그 파일이 있는 폴더에서 고르기 시작한다.
   */
  chooseToSave: (suggestedName: string, current?: FileRef) => Promise<FileRef | null>
  /** 파일에 쓸 수 있게 허용을 받는다. 사용자가 그만두면 false다. */
  requestWrite: (file: FileRef) => Promise<boolean>
  read: (file: FileRef) => Promise<FileContents>
  /** 파일의 내용을 `text`로 통째로 바꾼다. 실패하면 원래 내용이 남아 있어야 한다. */
  write: (file: FileRef, text: string) => Promise<void>
  isSame: (a: FileRef, b: FileRef) => Promise<boolean>
}

export type FileErrorReason =
  /** 파일이 없다. 지웠거나 옮겼거나 이름을 바꾼 것이다. */
  | 'notFound'
  /** 브라우저나 운영 체제가 막았다. */
  | 'blocked'
  /** 다른 프로그램이 쓰고 있다. */
  | 'locked'
  /** 남은 공간이 없다. */
  | 'full'
  /** 파일을 다루는 기능이 없는 브라우저다. */
  | 'unsupported'
  | 'unknown'

export class FileError extends Error {
  readonly reason: FileErrorReason

  constructor(reason: FileErrorReason, options?: ErrorOptions) {
    super(reason, options)
    this.reason = reason
  }
}
