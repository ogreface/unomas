import type { EventView, Kind } from '@flipside/engine'
import type { FeedEvent } from '../net/useRoom.js'

/**
 * The event → callout layer. The server sends an ordered `EventView[]` per action; we already fold
 * the resulting view into state immediately, and here we surface the *narration* — the human-legible
 * "what just happened" — as a short stack of self-fading toasts. An action card gets a louder banner
 * as well: see `CardBanner`.
 */
export function Feed({ feed, nameOf }: { feed: FeedEvent[]; nameOf: (id: string) => string }) {
  const visible = feed.filter(f => describe(f.event, nameOf) !== null).slice(-4)

  return (
    <div className="feed" aria-live="polite">
      {visible.map(f => (
        <div key={f.id} className={`toast toast--${f.event.t}`}>
          {describe(f.event, nameOf)}
        </div>
      ))}
    </div>
  )
}

/**
 * The loud half of the narration: an action card is announced in a banner as well as a toast,
 * because it changes something a player was counting on — whose move it is, which way play runs,
 * which side of every card is live — without that player having done anything.
 *
 * Apart from the toasts because where it stands is each screen's business. It fills whatever box it
 * is put in, and the screens put it over the piles: on the card it is about, and off the buttons a
 * player may be racing to press at that very moment (see `.card-banner` in the CSS).
 */
export function CardBanner({ feed, nameOf }: { feed: FeedEvent[]; nameOf: (id: string) => string }) {
  const banner = announce(feed, nameOf)
  if (!banner) return null
  // Keyed by the card it announces, so each one plays the flash once: the next action card replays
  // it, and the events that follow this one do not. It fades itself out (`banner-flash`).
  return (
    <div key={banner.id} className="card-banner">
      {banner.text}
    </div>
  )
}

/** A card on the table: one somebody played, or the one turned up to open a round. */
type CardEvent = Extract<EventView, { t: 'cardPlayed' | 'roundStarted' }>

const CARD_NAMES: Record<Exclude<Kind, 'number'>, string> = {
  skip: 'SKIP',
  skipEveryone: 'SKIP EVERYONE',
  reverse: 'REVERSE',
  draw1: 'DRAW ONE',
  draw5: 'DRAW FIVE',
  flip: 'FLIP',
  wild: 'WILD',
  wildDraw2: 'WILD DRAW TWO',
  wildDrawColor: 'WILD DRAW COLOR',
}

/**
 * The banner: the most recent action card still in the feed, and what it did.
 *
 * Not "the newest event, if it is an action card": a card is never the last thing its own action
 * does — its effects and the turn moving on follow it in the same batch — and the number cards
 * played after it must not take the banner down mid-flash.
 */
function announce(feed: FeedEvent[], nameOf: (id: string) => string): { id: number; text: string } | null {
  for (let i = feed.length - 1; i >= 0; i--) {
    const entry = feed[i]
    const card = entry?.event
    if (!entry || !card || (card.t !== 'cardPlayed' && card.t !== 'roundStarted')) continue
    const kind = card.face.kind
    if (kind === 'number') continue
    const outcome = outcomeOf(card, kind, aftermath(feed, i), nameOf)
    return { id: entry.id, text: outcome ? `${CARD_NAMES[kind]} — ${outcome}` : CARD_NAMES[kind] }
  }
  return null
}

/**
 * What a card set off: every event from the card to the next change of turn. The feed is one flat
 * run of events with no mark where an action ends, and that is the mark that works — a card's
 * effects all land before the turn moves on, and whatever comes after is somebody else's doing.
 */
function aftermath(feed: FeedEvent[], card: number): EventView[] {
  const events: EventView[] = []
  for (const { event } of feed.slice(card + 1)) {
    if (event.t === 'turnChanged' || event.t === 'cardPlayed' || event.t === 'roundStarted') break
    events.push(event)
  }
  return events
}

/** The half of the banner after the dash: who the card landed on, read off what it set off. */
function outcomeOf(
  card: CardEvent,
  kind: Exclude<Kind, 'number'>,
  after: EventView[],
  nameOf: (id: string) => string,
): string | null {
  const find = <T extends EventView['t']>(t: T) =>
    after.find((e): e is Extract<EventView, { t: T }> => e.t === t)
  const skipped = find('skipped')
  const drawn = find('cardsDrawn')
  const missesTurn = skipped ? `${nameOf(skipped.player)} misses a turn` : null
  // The count comes from the draw itself, so it is right when the piles ran short of the full five.
  const draws = drawn ? `${nameOf(drawn.player)} draws ${drawn.count}` : null

  switch (kind) {
    case 'skip':
      return missesTurn
    case 'reverse':
      // At a table of two the direction means nothing, and the Reverse is a Skip.
      return missesTurn ?? 'now the other way'
    case 'draw1':
    case 'draw5':
      return draws ?? missesTurn
    case 'skipEveryone': {
      const all = find('skippedEveryone')
      return all ? `${nameOf(all.by)} plays again` : missesTurn
    }
    case 'flip': {
      const flipped = find('flipped')
      return flipped ? `now the ${flipped.side} side` : null
    }
    case 'wild':
      // Turned up to open the round, nobody has declared a colour yet: the first player will.
      if (card.t === 'roundStarted') return `${nameOf(card.starter)} picks the colour`
      return card.declaredColor ? `now ${card.declaredColor}` : null
    case 'wildDraw2':
    case 'wildDrawColor': {
      // The challenge comes first: once it is open the banner must not change when it is answered.
      const challenge = find('challengeOpened')
      return challenge ? `${nameOf(challenge.challenger)} may challenge` : draws
    }
  }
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
