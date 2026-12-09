import type { Html } from 'effect/ui/html'
import type { PageRef } from '#domain/Citations'
import { parseFilename } from '#domain/FfuDocument'

export const shortName = (filename: string) => {
  const ref = parseFilename(filename)
  if (ref.kind === 'changeMemo') return ref.code === null ? ref.title : `KFU ${ref.code}`
  return ref.code ?? ref.title
}

export const pageChip = <M>(
  h: Html.H<M>,
  ref: PageRef,
  tooltip: string,
  open: (ref: PageRef) => M,
  label = `${shortName(ref.filename)} · p. ${ref.page}`,
) =>
  h.button
    .attr('type', 'button')
    .class('fact-source')
    .attr('title', tooltip)
    .attr('aria-label', `Open ${ref.filename} at page ${ref.page}`)
    .on('click', open(ref))
    .children(label)
