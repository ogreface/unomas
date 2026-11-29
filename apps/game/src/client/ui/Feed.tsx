import type { EventView, Side } from '@flipside/engine'
import type { FeedEvent } from '../net/useRoom.js'

/**
 * The event → callout layer. The server sends an ordered `EventView[]` per action; we already fold
 * the resulting view into state immediately, and here we surface the *narration* — the human-legible
 * "what just happened" — as a short stack of self-fading toasts. Flip gets a louder banner, because
 * the whole-pile inversion is exactly the moment a real player needs told what the new card is.
 */
export function Feed({ feed, nameOf }: { feed: FeedEvent[]; nameOf: (id: string) => string }) {
  const visible = feed.filter(f => describe(f.event, nameOf) !== null).slice(-4)
  const flip = newestFlip(feed)

  return (
    <>
      {/* Keyed by the flip it announces, so each one plays the flash once: a second Flip replays it,
          and the events that follow the first do not. It fades itself out (`flip-flash`). */}
      {flip && (
        <div key={flip.id} className="flip-banner">
          FLIP — now the {flip.side} side
        </div>
      )}
      <div className="feed" aria-live="polite">
        {visible.map(f => (
          <div key={f.id} className={`toast toast--${f.event.t}`}>
            {describe(f.event, nameOf)}
          </div>
        ))}
      </div>
    </>
  )
}

/**
 * The most recent Flip still in the feed. Not "the newest event, if it is a Flip": a Flip is never
 * the last thing its own action does — the turn moves on in the same batch — so that test only held
 * in the one case where the game stops dead on the flip, a wild turned up and waiting on a colour.
 */
function newestFlip(feed: FeedEvent[]): { id: number; side: Side } | null {
  for (let i = feed.length - 1; i >= 0; i--) {
    const entry = feed[i]
    if (entry?.event.t === 'flipped') return { id: entry.id, side: entry.event.side }
  }
  return null
}

/** A one-line narration for an event, or null for the ones too mechanical to show. */
export function describe(event: EventView, nameOf: (id: string) => string): string | null {
  switch (event.t) {
    case 'roundStarted':
      return `Round ${event.round} — ${nameOf(event.starter)} leads`
    case 'cardPlayed':
      return `${nameOf(event.player)} played ${faceLabel(event)}`
    case 'cardsDrawn':
      return `${nameOf(event.player)} drew ${event.count}`
    case 'passed':
      return `${nameOf(event.player)} passed`
    case 'timedOut':
      // The count is what stops the third one being a surprise: it is the strike that drops them.
      return event.limit > 0
        ? `${nameOf(event.player)} ran out of time (${event.strikes} of ${event.limit})`
        : `${nameOf(event.player)} ran out of time`
    case 'playerDropped':
      // Two different sentences, because one of them was the player's own choice.
      return event.reason === 'timeouts'
        ? `${nameOf(event.player)} was dropped from the game`
        : `${nameOf(event.player)} left the game`
    case 'challengeVoided':
      return `The draw is off — ${nameOf(event.challenger)} plays on`
    case 'flipped':
      return `Flipped to the ${event.side} side`
    case 'colorChosen':
      return `${nameOf(event.player)} chose ${event.color}`
    case 'directionChanged':
      return 'Play reversed'
    case 'skipped':
      return `${nameOf(event.player)} was skipped`
    case 'skippedEveryone':
      return `${nameOf(event.by)} skipped everyone`
    case 'unoCalled':
      return `${nameOf(event.player)} called UNO!`
    case 'unoPenalty':
      return `${nameOf(event.player)} was caught — +${event.cards}`
    case 'calloutFailed':
      return `${nameOf(event.player)} called out ${nameOf(event.target)} — safe`
    case 'challengeOpened':
      return `${nameOf(event.challenger)} may challenge`
    case 'challenged':
      return `${nameOf(event.challenger)} challenged ${nameOf(event.accused)} — ${event.guilty ? 'guilty' : 'innocent'}`
    case 'drawAccepted':
      return `${nameOf(event.player)} took the cards`
    case 'reshuffled':
      return `Reshuffled ${event.count} cards`
    case 'pilesExhausted':
      return 'Both piles are exhausted'
    case 'roundEnded':
      return `${nameOf(event.winner)} won the round (+${event.points})`
    case 'gameEnded':
      return `${nameOf(event.winner)} wins the game!`
    default:
      return null
  }
}

function faceLabel(event: Extract<EventView, { t: 'cardPlayed' }>): string {
  const face = event.face
  if (face.kind === 'number') return `${face.color} ${face.value}`
  if (face.color === null) return face.kind === 'wild' ? 'a Wild' : `a ${face.kind}`
  return `${face.color} ${face.kind}`
}
