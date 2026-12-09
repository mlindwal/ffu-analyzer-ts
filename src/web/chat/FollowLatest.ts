import { Effect } from 'effect'
import { Component, Mount } from 'effect/ui'

export const AT_BOTTOM_PX = 48

const isAtBottom = (node: HTMLElement) => node.scrollHeight - node.scrollTop - node.clientHeight <= AT_BOTTOM_PX

const followWhileAtBottom = (node: HTMLElement) => {
  let following = true
  const onScroll = () => {
    following = isAtBottom(node)
  }
  const observer = new MutationObserver(() => {
    if (following) node.scrollTop = node.scrollHeight
  })
  node.addEventListener('scroll', onScroll, { passive: true })
  observer.observe(node, { childList: true, subtree: true, characterData: true })
  return () => {
    observer.disconnect()
    node.removeEventListener('scroll', onScroll)
  }
}

export const FollowLatest = Mount.make('FollowLatest', {}, (node: HTMLElement) =>
  Effect.acquireRelease(
    Effect.sync(() => followWhileAtBottom(node)),
    (stop) => Effect.sync(stop),
  ).pipe(Effect.as(Component.noop)),
)
