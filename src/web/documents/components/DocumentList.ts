import { Schema } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Component, UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { PageRef } from '#domain/Citations'
import { type DocumentGroup, type DocumentSummary, groupDocuments } from '#domain/Document'
import { describeFailure } from '../../kit/describeFailure.ts'
import { LiveDocuments } from '../../queries/LiveDocuments.ts'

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

const documentName = (doc: DocumentSummary, inRevisionGroup: boolean) => {
  if (doc.kind === 'changeMemo') return doc.code ?? doc.title
  return doc.code !== null && !inRevisionGroup ? `${doc.code} ${doc.title}` : doc.title
}

type Message = typeof DocumentListMessage.Type

const documentItem = (
  h: Html.H<Message>,
  doc: DocumentSummary,
  options: { readonly open: boolean; readonly inRevisionGroup: boolean },
) =>
  h.li
    .key(doc.id)
    .class('document', doc.isLatest ? 'latest' : 'superseded', options.open && 'open')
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
          h.span.class('name').children(documentName(doc, options.inRevisionGroup)),
          h.span.class('meta').children(details(doc), !doc.isLatest && h.span.class('badge').children('Superseded')),
        ),
    )

const groupItem = (h: Html.H<Message>, group: DocumentGroup, openDocumentId: string | null) => {
  const inRevisionGroup = group.documents.length > 1
  const headed = inRevisionGroup || !group.key.startsWith('section-')
  return h.li
    .key(group.key)
    .class('group', headed ? 'headed' : 'single')
    .children(
      headed && h.h3.children(group.label),
      h.ul
        .class('members')
        .children(
          ...group.documents.map((doc) => documentItem(h, doc, { open: doc.id === openDocumentId, inRevisionGroup })),
        ),
    )
}

export const DocumentListNoDeps = Html.component({
  name: 'DocumentList',
  props: Schema.Struct({ openDocumentId: Schema.NullOr(Schema.String) }),
  model: Schema.Struct({}),
  message: DocumentListMessage,
  events: DocumentListEvent,
  queries: {
    documents: { query: LiveDocuments, args: () => ({}) },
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
                  .children(...groupDocuments(value).map((group) => groupItem(h, group, h.props.openDocumentId))),
        }),
      ),
})

export const DocumentList = DocumentListNoDeps.pipe(Component.provide(LiveDocuments.layer))
