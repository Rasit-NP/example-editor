import { resolveCitation, toCitableSources, type CitedSource } from '../bibliography/citation'
import { isValidCitationText, type CitationSettingKey } from '../bibliography/settings'
import type { Source } from '../bibliography/source'
import { addTextRow, createHelp, EMPTY_REASON, type RowContext, type TextRow } from './settingsRows'

/** 미리 보기에 쓰는 문헌. 저자, 연도, 외국 문헌인지만 다르다. */
const CITATION_SAMPLES: readonly Source[] = (
  [
    ['김철수', '2010'],
    ['이영희', '2015'],
    ['김철수 이영희', '2010'],
    ['김철수 이영희 박민수', '2010'],
    ['Coleman Kay', '1981'],
    ['Coleman Kay Smith', '1981'],
  ] as const
).map(([names, year]) => ({
  id: names,
  type: names.startsWith('C') ? 'foreignBook' : 'book',
  authors: names.split(' ').map((name) => ({ name, given: '' })),
  year,
  title: names,
}))

function citationRow(
  key: CitationSettingKey,
  name: string,
  presets: readonly string[],
  cited: readonly CitedSource[],
): TextRow {
  const write: TextRow['write'] = ({ numbering, bibliography }, value) => {
    const citation = { ...bibliography.citation, [key]: value }
    return { numbering, bibliography: { ...bibliography, citation } }
  }
  return {
    key,
    name,
    presets,
    read: ({ bibliography }) => bibliography.citation[key],
    write,
    preview: (value, settings) => {
      const { bibliography } = write(settings, value)
      const citable = toCitableSources(CITATION_SAMPLES, new Set(), bibliography)
      return resolveCitation(citable, cited, 'parenthetical').text
    },
    explainInvalid: (value) => (isValidCitationText(key, value) ? null : EMPTY_REASON),
  }
}

const cite = (sourceId: string, pages = ''): CitedSource => ({ sourceId, pages })

const CITATION_ROWS: readonly TextRow[] = [
  citationRow('authorYearJoiner', '저자와 연도 사이', [' ', ', '], [cite('김철수')]),
  citationRow('pagesJoiner', '쪽수 앞', [': ', ':', ', '], [cite('김철수', '35')]),
  citationRow('sourceJoiner', '여러 문헌 사이', [', ', '; '], [cite('김철수'), cite('이영희')]),
  citationRow('domesticAuthorJoiner', '국내 저자 사이', ['·', ', '], [cite('김철수 이영희')]),
  citationRow('domesticOthers', '국내 저자 셋 이상', ['외', '등'], [cite('김철수 이영희 박민수')]),
  citationRow('foreignAuthorJoiner', '외국 저자 사이', [' & ', ' and '], [cite('Coleman Kay')]),
  citationRow('foreignOthers', '외국 저자 셋 이상', ['et al.', '외'], [cite('Coleman Kay Smith')]),
]

/** 본문 인용의 표기를 고치는 갈래 */
export function createCitationSection(context: RowContext): HTMLElement {
  const dom = document.createElement('section')
  for (const row of CITATION_ROWS) addTextRow(dom, row, context)
  dom.append(
    createHelp(
      '본문에 넣은 인용이 모두 바뀝니다. 직접 입력할 때는 띄어쓰기도 입력한 그대로 들어갑니다. 저자가 셋 이상일 때의 말은 첫 저자 뒤에 한 칸 띄어 붙습니다. Enter를 누르거나 입력 칸을 벗어나면 문서에 적용됩니다.',
    ),
    createHelp('참고문헌 목록에는 저자를 모두 적으므로 이 설정이 적용되지 않습니다.'),
  )
  return dom
}
