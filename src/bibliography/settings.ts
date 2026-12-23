import { SOURCE_TYPES, type SourceType } from './source'
import { DEFAULT_TEMPLATES, findTemplateProblem } from './template'

/** 본문 인용의 모양. 저자를 잇고 줄이는 것은 인용에만 쓰고 참고문헌 목록에는 쓰지 않는다. */
export interface CitationSettings {
  /** 괄호 속 인용에서 저자와 연도 사이에 넣는 글 */
  authorYearJoiner: string
  /** 쪽수 앞에 넣는 글 */
  pagesJoiner: string
  /** 괄호 속 인용에서 저자가 다른 문헌 사이에 넣는 글 */
  sourceJoiner: string
  /** 국내 저자가 둘일 때 사이에 넣는 글 */
  domesticAuthorJoiner: string
  /** 국내 저자가 셋 이상일 때 첫 저자 뒤에 띄어 쓰는 말 */
  domesticOthers: string
  foreignAuthorJoiner: string
  foreignOthers: string
}

export type CitationSettingKey = keyof CitationSettings

/** 종류마다 직접 쓴 틀. 기본 틀을 쓰는 종류는 없다. */
export type SourceTemplates = Readonly<Partial<Record<SourceType, string>>>

/** 인용과 참고문헌 목록의 표기 설정 */
export interface BibliographySettings {
  citation: Readonly<CitationSettings>
  sourceTemplates: SourceTemplates
}

export const DEFAULT_BIBLIOGRAPHY_SETTINGS: Readonly<BibliographySettings> = {
  citation: {
    authorYearJoiner: ' ',
    pagesJoiner: ': ',
    sourceJoiner: ', ',
    domesticAuthorJoiner: '·',
    domesticOthers: '외',
    foreignAuthorJoiner: ' & ',
    foreignOthers: 'et al.',
  },
  sourceTemplates: {},
}

const CITATION_KEYS = Object.keys(DEFAULT_BIBLIOGRAPHY_SETTINGS.citation) as CitationSettingKey[]
const SOURCE_TYPE_KEYS = Object.keys(SOURCE_TYPES) as SourceType[]

/**
 * 인용의 설정으로 쓸 수 있는 글인지 본다. 사이에 넣는 글은 공백 하나여도 되지만,
 * 저자를 줄이는 말은 공백뿐이면 저자가 더 있다는 것을 알 수 없다.
 */
export function isValidCitationText(key: CitationSettingKey, text: string): boolean {
  return (key === 'domesticOthers' || key === 'foreignOthers' ? text.trim() : text) !== ''
}

/** 그 종류에 쓰는 틀 */
export function getTemplate({ sourceTemplates }: BibliographySettings, type: SourceType): string {
  return sourceTemplates[type] ?? DEFAULT_TEMPLATES[type]
}

/** 한 종류의 틀을 바꾼 설정. 기본 틀과 같으면 직접 쓴 틀을 없앤다. */
export function withTemplate(
  settings: BibliographySettings,
  type: SourceType,
  template: string,
): BibliographySettings {
  const { [type]: _previous, ...rest } = settings.sourceTemplates
  const sourceTemplates =
    template === DEFAULT_TEMPLATES[type] ? rest : { ...rest, [type]: template }
  return { ...settings, sourceTemplates }
}

export function isSameBibliographySettings(
  a: BibliographySettings,
  b: BibliographySettings,
): boolean {
  return (
    CITATION_KEYS.every((key) => a.citation[key] === b.citation[key]) &&
    SOURCE_TYPE_KEYS.every((type) => getTemplate(a, type) === getTemplate(b, type))
  )
}

/**
 * 저장해 둔 값을 설정으로 읽는다. 쓸 수 없는 값이 하나라도 있으면 null이다.
 * 이 설정이 생기기 전에 저장한 것에는 없으므로, 빠진 항목은 기본값을 쓴다.
 */
export function parseBibliographySettings(value: unknown): BibliographySettings | null {
  const { citation = {}, sourceTemplates = {} } = toRecord(value) ?? {}
  const savedCitation = toRecord(citation)
  const savedTemplates = toRecord(sourceTemplates)
  if (!savedCitation || !savedTemplates) return null

  const parsedCitation = { ...DEFAULT_BIBLIOGRAPHY_SETTINGS.citation }
  for (const key of CITATION_KEYS) {
    const text = savedCitation[key]
    if (text === undefined) continue
    if (typeof text !== 'string' || !isValidCitationText(key, text)) return null
    parsedCitation[key] = text
  }
  let settings: BibliographySettings = { citation: parsedCitation, sourceTemplates: {} }
  for (const type of SOURCE_TYPE_KEYS) {
    const template = savedTemplates[type]
    if (template === undefined) continue
    if (typeof template !== 'string' || findTemplateProblem(type, template)) return null
    settings = withTemplate(settings, type, template)
  }
  return settings
}

function toRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}
