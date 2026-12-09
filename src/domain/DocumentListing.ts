import { Schema } from 'effect'

export const GroupTitle = Schema.Struct({ number: Schema.Int, title: Schema.String })
export type GroupTitle = typeof GroupTitle.Type

const LISTING_HEADING = /förteckning över förfrågningsunderlag/i
const NEXT_AF_CODE = /^AF[A-Z]{1,2}\.\d+\s/
const GROUP_LINE = /^(?<number>\d{1,2})\.\s+(?<title>\S.*)$/
const CONTINUATION = /^[a-zåäö(]/
const TRAILING_PERIOD = /\.$/

const listingLines = (pages: ReadonlyArray<{ readonly text: string }>): ReadonlyArray<string> => {
  const lines = pages.flatMap((page) => page.text.split('\n').map((line) => line.trim()))
  const start = lines.findIndex((line) => LISTING_HEADING.test(line))
  if (start === -1) return []
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((line) => NEXT_AF_CODE.test(line))
  return end === -1 ? rest : rest.slice(0, end)
}

export const parseGroupTitles = (pages: ReadonlyArray<{ readonly text: string }>): ReadonlyArray<GroupTitle> => {
  const titles: Array<GroupTitle> = []
  let open: { number: number; parts: Array<string> } | null = null
  const close = () => {
    if (open !== null) titles.push({ number: open.number, title: open.parts.join(' ').replace(TRAILING_PERIOD, '') })
    open = null
  }
  for (const line of listingLines(pages)) {
    const group = GROUP_LINE.exec(line)?.groups
    if (group?.number !== undefined && group.title !== undefined) {
      close()
      open = { number: Number(group.number), parts: [group.title] }
    } else if (open !== null && CONTINUATION.test(line)) open.parts.push(line)
    else close()
  }
  close()
  return titles
}

export const groupNumber = (code: string): number | null => {
  const major = Number(code.split('.')[0])
  return Number.isInteger(major) ? major : null
}

export const groupHeading = (number: number, titles: ReadonlyArray<GroupTitle>): string => {
  const title = titles.find((t) => t.number === number)?.title
  const padded = String(number).padStart(2, '0')
  return title === undefined ? padded : `${padded} – ${title}`
}

export const entryNumber = (code: string): string | null => {
  const [, ...rest] = code.split('.')
  return rest.length === 0 ? null : rest.join('.')
}
