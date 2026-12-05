import { Schema } from 'effect'

/** A processed FFU document as the browser and the model see it. `id` is the Convex document id. */
export const DocumentSummary = Schema.Struct({
  id: Schema.String,
  filename: Schema.String,
})
export type DocumentSummary = typeof DocumentSummary.Type
