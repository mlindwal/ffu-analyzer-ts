/**
 * Errors that cross the Convex boundary.
 *
 * The server fails with these, the Convex adapter encodes them into
 * `ConvexError` data, and the browser decodes that data back with `AppError`.
 * Anything else (a defect) reaches the browser as `InternalError`.
 */
import { Schema } from 'effect'

export class DocumentNotFound extends Schema.TaggedError<DocumentNotFound>()('DocumentNotFound', {
  documentId: Schema.String,
}) {}

export class UploadNotFound extends Schema.TaggedError<UploadNotFound>()('UploadNotFound', {
  storageId: Schema.String,
}) {}

export class PdfExtractionError extends Schema.TaggedError<PdfExtractionError>()('PdfExtractionError', {
  filename: Schema.String,
  message: Schema.String,
}) {}

export class LanguageModelError extends Schema.TaggedError<LanguageModelError>()('LanguageModelError', {
  message: Schema.String,
}) {}

export class ThreadNotFound extends Schema.TaggedError<ThreadNotFound>()('ThreadNotFound', {
  threadId: Schema.String,
}) {}

export class NoDocuments extends Schema.TaggedError<NoDocuments>()('NoDocuments', {}) {}

export class EmbeddingError extends Schema.TaggedError<EmbeddingError>()('EmbeddingError', {
  message: Schema.String,
}) {}

export class ToolStepLimitExceeded extends Schema.TaggedError<ToolStepLimitExceeded>()('ToolStepLimitExceeded', {
  steps: Schema.Number,
}) {}

export class InternalError extends Schema.TaggedError<InternalError>()('InternalError', {
  message: Schema.String,
}) {}

export const AppError = Schema.Union([
  DocumentNotFound,
  UploadNotFound,
  PdfExtractionError,
  LanguageModelError,
  EmbeddingError,
  ThreadNotFound,
  NoDocuments,
  ToolStepLimitExceeded,
  InternalError,
])
export type AppError = typeof AppError.Type

/** A short, user-facing description of an error. */
export const describeAppError = (error: AppError): string => {
  switch (error._tag) {
    case 'DocumentNotFound':
      return `Document ${error.documentId} was not found.`
    case 'UploadNotFound':
      return 'The uploaded file is no longer available. Try processing again.'
    case 'PdfExtractionError':
      return `Could not read ${error.filename}: ${error.message}`
    case 'LanguageModelError':
      return `The language model request failed: ${error.message}`
    case 'ThreadNotFound':
      return 'This conversation belongs to documents that have been replaced. Start a new one.'
    case 'NoDocuments':
      return 'No FFU has been processed yet. Choose its PDF files first.'
    case 'EmbeddingError':
      return `Indexing the text failed: ${error.message}`
    case 'ToolStepLimitExceeded':
      return `Gave up after ${error.steps} document lookups without reaching an answer.`
    case 'InternalError':
      return 'Something went wrong on the server.'
  }
}
