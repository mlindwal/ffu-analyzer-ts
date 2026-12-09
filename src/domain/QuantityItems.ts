import { Schema } from 'effect'

export const QuantityUnit = Schema.Literals(['m', 'm2', 'm3', 'st', 'ton', 'kg', 'tim', 'km', 'ha'])
export type QuantityUnit = typeof QuantityUnit.Type

export const ParsedItem = Schema.Struct({
  code: Schema.String,
  heading: Schema.String,
  text: Schema.String,
  unit: QuantityUnit,
  quantity: Schema.Number,
  page: Schema.Int,
})
export type ParsedItem = typeof ParsedItem.Type

export interface DisciplineHeading {
  readonly letter: string
  readonly heading: string
  readonly page: number
}

export type UnitlessLine = Omit<ParsedItem, 'unit'>

export interface ParsedQuantities {
  readonly items: ReadonlyArray<ParsedItem>
  readonly unitless: ReadonlyArray<UnitlessLine>
  readonly disciplines: ReadonlyArray<DisciplineHeading>
  readonly revision: string | null
  readonly markedCodes: ReadonlyArray<string>
}

const AMOUNT = String.raw`\d{1,3}(?: \d{3})+(?:,\d+)?|\d+(?:,\d+)?`
const QUANTITY_LINE = new RegExp(
  String.raw`^(?:(?<text>.*?)\s+)?(?:[RO]\s+)?(?<unit>${QuantityUnit.literals.join('|')})\s+(?<amount>${AMOUNT})(?:\s+\d[\d ]*,\d{2})?$`,
)
const UNITLESS_LINE = new RegExp(String.raw`^(?<text>\D.{0,60}?)\s+(?<amount>${AMOUNT})$`)
const DOTTED_CODE = /^(?<code>[A-Z]{1,4}(?:\.\d+)+)(?:\s+(?<title>.+))?$/
const GROUP_CODE = /^(?<code>[A-Z]{2,4})\s+(?<title>[A-ZÅÄÖ][A-ZÅÄÖ ,.\-/]+)$/
const DISCIPLINE_LINE = /^(?<letter>[A-Z])(?:\s+(?<title>[A-ZÅÄÖ][A-ZÅÄÖ ,.\-/]+))?$/
const UPPERCASE_TITLE = /^[A-ZÅÄÖ][A-ZÅÄÖ ,.\-/]+$/
const LABEL_START = /^"[^"]+"/
const CODE_REFERENCE = /^[A-Z]{1,4}(?:\.\d+)+$/
const ORDER_COLUMN = /(?:^|\s+)[RO]$/
const REVISION_HEADER = /^\d{4}-\d{2}-\d{2}\s+(?<letter>[A-Z])$/m
const REVISION_MARK = /^(?<mark>[A-Z])\s+(?=\S)/

export const revisionLetter = (pages: ReadonlyArray<{ readonly text: string }>): string | null =>
  REVISION_HEADER.exec(pages[0]?.text ?? '')?.groups?.letter ?? null

interface Line {
  readonly text: string
  readonly marked: boolean
}

const unmark = (line: string, revision: string | null): Line => {
  const mark = REVISION_MARK.exec(line)?.groups?.mark
  if (revision === null || mark === undefined || mark > revision || DISCIPLINE_LINE.test(line))
    return { text: line, marked: false }
  return { text: line.slice(mark.length).trim(), marked: mark === revision }
}

export const parseAmount = (amount: string): number => Number(amount.replace(/ /g, '').replace(',', '.'))

interface CodeHeading {
  readonly code: string
  readonly title: string | null
}

const codeHeading = (line: string): CodeHeading | null => {
  const dotted = DOTTED_CODE.exec(line)?.groups
  if (dotted?.code !== undefined) return { code: dotted.code, title: dotted.title ?? null }
  const group = GROUP_CODE.exec(line)?.groups
  if (group?.code !== undefined) return { code: group.code, title: group.title ?? null }
  return null
}

const UNFINISHED = /[-,]$/

const continuesTitle = (line: string | undefined, previous: string): line is string =>
  line !== undefined &&
  UPPERCASE_TITLE.test(line) &&
  !DISCIPLINE_LINE.test(line) &&
  (UNFINISHED.test(previous) || codeHeading(line) === null)

const disciplineAt = (lines: ReadonlyArray<string>, index: number): { letter: string; heading: string } | null => {
  const match = DISCIPLINE_LINE.exec(lines[index] ?? '')?.groups
  if (match?.letter === undefined) return null
  const parts = match.title === undefined ? [] : [match.title]
  let next = index + 1
  while (continuesTitle(lines[next], parts.at(-1) ?? '')) {
    parts.push(lines[next] ?? '')
    next += 1
  }
  return parts.length === 0 ? null : { letter: match.letter, heading: parts.join(' ').replace(/\s+/g, ' ') }
}

interface ParseState {
  code: string
  heading: string
  awaitingTitle: boolean
  label: string | null
}

const quantityItem = (line: string, state: ParseState, page: number): ParsedItem | null => {
  const match = QUANTITY_LINE.exec(line)?.groups
  if (match?.unit === undefined || match.amount === undefined || state.code === '') return null
  const stripped = (match.text ?? '').replace(ORDER_COLUMN, '').trim()
  const own = CODE_REFERENCE.test(stripped) ? '' : stripped
  const text = state.label !== null && !LABEL_START.test(own) ? `${state.label} ${own}`.trim() : own
  return {
    code: state.code,
    heading: state.heading,
    text,
    unit: Schema.decodeUnknownSync(QuantityUnit)(match.unit),
    quantity: parseAmount(match.amount),
    page,
  }
}

const followHeading = (line: string, state: ParseState) => {
  const heading = codeHeading(line)
  if (heading !== null) {
    state.code = heading.code
    state.heading = heading.title ?? ''
    state.awaitingTitle = heading.title === null
    state.label = null
    return true
  }
  if (state.awaitingTitle) {
    state.heading = line
    state.awaitingTitle = false
    return true
  }
  return false
}

const followLabel = (line: string, state: ParseState) => {
  if (LABEL_START.test(line)) state.label = line
  else if (state.label !== null) state.label = `${state.label} ${line}`
}

const followLine = (
  lines: ReadonlyArray<string>,
  index: number,
  page: number,
  state: ParseState,
  disciplines: Array<DisciplineHeading>,
) => {
  const discipline = disciplineAt(lines, index)
  if (discipline !== null && !disciplines.some((d) => d.letter === discipline.letter)) {
    disciplines.push({ ...discipline, page })
    return
  }
  const line = lines[index] ?? ''
  if (!followHeading(line, state)) followLabel(line, state)
}

const unitlessLine = (line: string, state: ParseState, page: number): UnitlessLine | null => {
  const match = UNITLESS_LINE.exec(line)?.groups
  if (match?.text === undefined || match.amount === undefined || state.code === '') return null
  return { code: state.code, heading: state.heading, text: match.text, quantity: parseAmount(match.amount), page }
}

interface Found {
  readonly items: Array<ParsedItem>
  readonly unitless: Array<UnitlessLine>
  readonly disciplines: Array<DisciplineHeading>
  readonly markedCodes: Set<string>
}

interface Position {
  readonly lines: ReadonlyArray<string>
  readonly index: number
  readonly page: number
}

const readLine = (line: Line, { lines, index, page }: Position, state: ParseState, found: Found) => {
  const item = quantityItem(line.text, state, page)
  const bare = item === null && line.marked ? unitlessLine(line.text, state, page) : null
  if (item !== null) found.items.push(item)
  else if (bare !== null) found.unitless.push(bare)
  else followLine(lines, index, page, state, found.disciplines)
  if (item !== null || bare !== null) state.label = null
  if (line.marked && state.code !== '') found.markedCodes.add(state.code)
}

export const parseQuantityPages = (
  pages: ReadonlyArray<{ readonly page: number; readonly text: string }>,
): ParsedQuantities => {
  const found: Found = { items: [], unitless: [], disciplines: [], markedCodes: new Set() }
  const revision = revisionLetter(pages)
  const state: ParseState = { code: '', heading: '', awaitingTitle: false, label: null }
  for (const { page, text } of pages) {
    const marked = text.split('\n').map((line) => unmark(line.trim(), revision))
    const lines = marked.map((line) => line.text)
    marked.forEach((line, index) => {
      readLine(line, { lines, index, page }, state, found)
    })
  }
  const { items, unitless, disciplines, markedCodes } = found
  return { items, unitless, disciplines, revision, markedCodes: [...markedCodes] }
}
