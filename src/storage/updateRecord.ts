const STORAGE_KEY = 'example-editor:update-seen'

/**
 * 이 PC에서 마지막으로 알린 버전이다. 기록이 없으면 null이다.
 * 브라우저가 기록을 막으면 undefined다. 그때는 열 때마다 나오지 않게 알리지 않는다.
 */
export function readSeenUpdate(): string | null | undefined {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return undefined
  }
}

/** 이 버전까지 알렸다고 남긴다. 남기지 못하면 false다. */
export function writeSeenUpdate(version: string): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, version)
    return true
  } catch {
    return false
  }
}
