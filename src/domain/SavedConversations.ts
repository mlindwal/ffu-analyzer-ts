import { Schema } from 'effect'

export const SavedConversation = Schema.Struct({
  threadId: Schema.String,
  title: Schema.String,
  startedAt: Schema.Number,
})
export type SavedConversation = typeof SavedConversation.Type

export const SavedConversations = Schema.Struct({
  jobId: Schema.String,
  active: Schema.NullOr(Schema.String),
  conversations: Schema.Array(SavedConversation),
})
export type SavedConversations = typeof SavedConversations.Type

export const MAX_SAVED_CONVERSATIONS = 50

export const HistoryChange = Schema.TaggedUnion({
  ProjectChanged: { jobId: Schema.String },
  Started: { jobId: Schema.String, threadId: Schema.String, title: Schema.String },
  Selected: { jobId: Schema.String, threadId: Schema.NullOr(Schema.String) },
})
export type HistoryChange = typeof HistoryChange.Type

const emptyFor = (jobId: string): SavedConversations => ({ jobId, active: null, conversations: [] })

export const savedFor = (saved: SavedConversations | null, jobId: string): SavedConversations =>
  saved !== null && saved.jobId === jobId ? saved : emptyFor(jobId)

export const applyHistoryChange = (
  saved: SavedConversations | null,
  change: HistoryChange,
  now: number,
): SavedConversations => {
  const current = savedFor(saved, change.jobId)
  switch (change._tag) {
    case 'ProjectChanged':
      return current
    case 'Started':
      return {
        ...current,
        active: change.threadId,
        conversations: [
          { threadId: change.threadId, title: change.title, startedAt: now },
          ...current.conversations.filter((c) => c.threadId !== change.threadId),
        ].slice(0, MAX_SAVED_CONVERSATIONS),
      }
    case 'Selected':
      return change.threadId === null || current.conversations.some((c) => c.threadId === change.threadId)
        ? { ...current, active: change.threadId }
        : current
  }
}
