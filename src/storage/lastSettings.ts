import { DEFAULT_NUMBERING_SETTINGS, type NumberingSettings } from '../numbering/numbering'
import { parseNumberingSettings } from '../numbering/settings'

const STORAGE_KEY = 'example-editor:last-numbering-settings'

/** 이 PC의 설정 창에서 마지막으로 고른 표기 설정. 없거나 읽을 수 없으면 기본값이다. */
export function loadLastSettings(): Readonly<NumberingSettings> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    return parseNumberingSettings(saved) ?? DEFAULT_NUMBERING_SETTINGS
  } catch {
    return DEFAULT_NUMBERING_SETTINGS
  }
}

/** 새 문서에서 쓸 수 있게 설정 창에서 고른 설정을 남긴다. 파일에서 온 설정에는 쓰지 않는다. */
export function saveLastSettings(settings: Readonly<NumberingSettings>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // 브라우저가 저장을 막아도 지금 문서의 설정은 그대로 쓸 수 있다.
  }
}
