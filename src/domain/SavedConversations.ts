/**
 * The conversations this browser has had about the current project.
 *
 * There is no sign-in, so the server's threads are not listed for everyone:
 * each browser remembers only the threads it started (id, first question,
 * time). The messages themselves stay on the server. A new project (ingest
 * job) deletes the old threads there, so the history is dropped with it.
 */
import { Schema } from 'effect'

export const SavedConversation = Schema.Struct({
  threadId: Schema.String,
  /** The first question. */
  title: Schema.String,
  /** Epoch milliseconds. */
  startedAt: Schema.Number,
})
export type SavedConversation = typeof SavedConversation.Type

export const SavedConversations = Schema.Struct({
  /** The ingest job (project) the conversations belong to. */
  jobId: Schema.String,
  /** The conversation to reopen after a reload; null for a fresh one. */
  active: Schema.NullOr(Schema.String),
  /** Newest first. */
  conversations: Schema.Array(SavedConversation),
})
export type SavedConversations = typeof SavedConversations.Type

/** Enough to find an old conversation; the oldest fall off. */
export const MAX_SAVED_CONVERSATIONS = 50

export const HistoryChange = Schema.TaggedUnion({
  /** The current project is `jobId`; anything saved for another project is dropped. */
  ProjectChanged: { jobId: Schema.String },
  /** A new conversation started with `title` as its first question. */
  Started: { jobId: Schema.String, threadId: Schema.String, title: Schema.String },
  /** The user switched conversation (null: a fresh one). */
  Selected: { jobId: Schema.String, threadId: Schema.NullOr(Schema.String) },
})
export type HistoryChange = typeof HistoryChange.Type

const emptyFor = (jobId: string): SavedConversations => ({ jobId, active: null, conversations: [] })

/** What is saved for `jobId`: nothing if the saved history belongs to another project. */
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
