/**
 * The current documents grouped by section, with superseded revisions marked. Opening one shows it in the
 * viewer; the one the viewer shows is highlighted, and clicking it again closes the viewer.
 */
import { Schema } from 'effect'
import { AsyncResult } from 'effect/reactivity'
import { Component, UiSchema } from 'effect/ui'
import { Html } from 'effect/ui/html'
import { PageRef } from '#domain/Citations'
import { type DocumentSummary, groupDocuments } from '#domain/Document'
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

/** Change memos by number; a section's only document by code and title; revisions by title alone. */
const documentName = (doc: DocumentSummary, inRevisionGroup: boolean) =>
  doc.kind === 'changeMemo'
    ? (doc.code ?? doc.title)
    : doc.code !== null && !inRevisionGroup
      ? `${doc.code} ${doc.title}`
      : doc.title

export const DocumentListNoDeps = Html.component({
  name: 'DocumentList',
  /** The document the viewer shows, if any. */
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
              : h.ul.class('groups').children(
                  ...groupDocuments(value).map((group) => {
                    // A section with one document is labelled by the document itself.
                    const headed = group.documents.length > 1 || !group.key.startsWith('section-')
                    return h.li
                      .key(group.key)
                      .class('group', headed ? 'headed' : 'single')
                      .children(
                        headed && h.h3.children(group.label),
                        h.ul.class('members').children(
                          ...group.documents.map((doc) =>
                            h.li
                              .key(doc.id)
                              .class(
                                'document',
                                doc.isLatest ? 'latest' : 'superseded',
                                doc.id === h.props.openDocumentId && 'open',
                              )
                              .children(
                                h.button
                                  .attr('type', 'button')
                                  .attr(
                                    'title',
                                    doc.id === h.props.openDocumentId ? `Close ${doc.filename}` : doc.filename,
                                  )
                                  .attr('aria-current', doc.id === h.props.openDocumentId ? 'true' : 'false')
                                  .on(
                                    'click',
                                    DocumentListMessage.ClickedDocument({
                                      source: { documentId: doc.id, filename: doc.filename, page: 1 },
                                    }),
                                  )
                                  .children(
                                    h.span.class('name').children(documentName(doc, group.documents.length > 1)),
                                    h.span
                                      .class('meta')
                                      .children(
                                        details(doc),
                                        !doc.isLatest && h.span.class('badge').children('Superseded'),
                                      ),
                                  ),
                              ),
                          ),
                        ),
                      )
                  }),
                ),
        }),
      ),
})

export const DocumentList = DocumentListNoDeps.pipe(Component.provide(LiveDocuments.layer))
