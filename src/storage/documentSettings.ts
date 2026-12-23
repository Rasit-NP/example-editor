import {
  DEFAULT_BIBLIOGRAPHY_SETTINGS,
  isSameBibliographySettings,
  parseBibliographySettings,
  type BibliographySettings,
} from '../bibliography/settings'
import { DEFAULT_NUMBERING_SETTINGS, type NumberingSettings } from '../numbering/numbering'
import { isSameSettings, parseNumberingSettings } from '../numbering/settings'

/** 문서와 함께 저장하는 표기 설정 전부 */
export interface DocumentSettings {
  /** 예문과 참조 */
  numbering: Readonly<NumberingSettings>
  /** 본문 인용과 참고문헌 목록 */
  bibliography: Readonly<BibliographySettings>
}

export const DEFAULT_DOCUMENT_SETTINGS: Readonly<DocumentSettings> = {
  numbering: DEFAULT_NUMBERING_SETTINGS,
  bibliography: DEFAULT_BIBLIOGRAPHY_SETTINGS,
}

export function isSameDocumentSettings(a: DocumentSettings, b: DocumentSettings): boolean {
  return (
    isSameSettings(a.numbering, b.numbering) &&
    isSameBibliographySettings(a.bibliography, b.bibliography)
  )
}

/**
 * 저장할 모양으로 바꾼다. 인용과 목록의 설정이 생기기 전에 저장한 것과 같은 모양이 되게,
 * 예문과 참조의 설정을 묶지 않고 그 옆에 인용과 목록의 설정을 둔다.
 */
export function toStoredSettings({ numbering, bibliography }: DocumentSettings): object {
  return { ...numbering, ...bibliography }
}

/** 저장해 둔 값을 읽는다. 예전에 저장해서 빠진 항목은 기본값을 쓴다. 읽을 수 없으면 null이다. */
export function parseStoredSettings(value: unknown): DocumentSettings | null {
  const numbering = parseNumberingSettings(value)
  const bibliography = parseBibliographySettings(value)
  return numbering && bibliography && { numbering, bibliography }
}
