import { Schema } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Component, UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { PageRef } from '#domain/Citations'
import { type DocumentEntry, type DocumentGroup, type DocumentSummary, groupDocuments } from '#domain/Document'
import { describeFailure } from '../../kit/describeFailure.ts'
import { LiveDocuments } from '../../queries/LiveDocuments.ts'
import { LiveGroupTitles } from '../../queries/LiveGroupTitles.ts'

export const DocumentListMessage = UiSchema.TaggedEnum({
  ClickedDocument: { source: PageRef },
})

export const DocumentListEvent = UiSchema.TaggedEnum({
  OpenedDocument: { source: PageRef },
  ClosedDocument: {},
})

const details = (doc: DocumentSummary) =>
  [
    `${doc.pageCount} ${doc.pageCount === 1 ? 'page' : 'pages'}`,
    doc.revisedOn === null ? null : `rev. ${doc.revisedOn}`,
  ]
    .filter((x) => x !== null)
    .join(' · ')

type Message = typeof DocumentListMessage.Type

const documentItem = (
  h: Html.H<Message>,
  doc: DocumentSummary,
  options: { readonly name: string; readonly open: boolean; readonly older: boolean },
) =>
  h.li
    .key(doc.id)
    .class('document', doc.isLatest ? 'latest' : 'superseded', options.older && 'older', options.open && 'open')
    .children(
      h.button
        .attr('type', 'button')
        .attr('title', options.open ? `Close ${doc.filename}` : doc.filename)
        .attr('aria-current', options.open ? 'true' : 'false')
        .on(
          'click',
          DocumentListMessage.ClickedDocument({ source: { documentId: doc.id, filename: doc.filename, page: 1 } }),
        )
        .children(
          h.span.class('name').children(options.name),
          h.span.class('meta').children(details(doc), !doc.isLatest && h.span.class('badge').children('Superseded')),
        ),
    )

const entryItems = (h: Html.H<Message>, entry: DocumentEntry, openDocumentId: string | null) =>
  entry.revisions.map((doc, index) =>
    documentItem(h, doc, { name: entry.name, open: doc.id === openDocumentId, older: index > 0 }),
  )

const groupItem = (h: Html.H<Message>, group: DocumentGroup, openDocumentId: string | null) =>
  h.li
    .key(group.key)
    .class('group', 'headed')
    .children(
      h.h3.attr('title', group.label).children(group.label),
      h.ul.class('members').children(...group.entries.flatMap((entry) => entryItems(h, entry, openDocumentId))),
    )

export const DocumentListNoDeps = Html.component({
  name: 'DocumentList',
  props: Schema.Struct({ openDocumentId: Schema.NullOr(Schema.String) }),
  model: Schema.Struct({}),
  message: DocumentListMessage,
  events: DocumentListEvent,
  queries: {
    documents: { query: LiveDocuments, args: () => ({}) },
    titles: { query: LiveGroupTitles, args: () => ({}) },
  },
}).make({
  init: () => ({}),
  update: {
    ClickedDocument: ($, { source }) =>
      $.emit(
        source.documentId === $.props.openDocumentId
          ? DocumentListEvent.ClosedDocument()
          : DocumentListEvent.OpenedDocument({ source }),
      ),
  },
  view: (h) =>
    h.nav
      .class('panel', 'documents')
      .attr('aria-label', 'Documents')
      .children(
        h.h2.children(
          'Documents ',
          AsyncResult.match(h.queries.documents, {
            onInitial: () => null,
            onFailure: () => null,
            onSuccess: ({ value }) =>
              value.length > 0 &&
              h.span.class('count').attr('title', `${value.length} documents`).children(`${value.length}`),
          }),
        ),
        AsyncResult.match(h.queries.documents, {
          onInitial: () => h.p.class('status').children('Loading…'),
          onFailure: ({ cause }) => h.p.class('error').attr('role', 'alert').children(describeFailure(cause)),
          onSuccess: ({ value }) =>
            value.length === 0
              ? h.p.class('status').children('No documents yet. Choose the PDFs of a tender package to start.')
              : h.ul
                  .class('groups')
                  .children(
                    ...groupDocuments(value, AsyncResult.isSuccess(h.queries.titles) ? h.queries.titles.value : []).map(
                      (group) => groupItem(h, group, h.props.openDocumentId),
                    ),
                  ),
        }),
      ),
})

export const DocumentList = DocumentListNoDeps.pipe(Component.provide([LiveDocuments.layer, LiveGroupTitles.layer]))
