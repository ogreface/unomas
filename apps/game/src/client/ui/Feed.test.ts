/**
 * The feed is how the table finds out *why* something happened, and a player disappearing is the
 * case where that matters most: a hand of cards vanishes and the turn jumps, with nobody there to
 * say what they did. These are the three lines that explain it.
 */

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe as suite, expect, it } from 'vitest'
import type { Color, EventView, Face, Kind } from '@flipside/engine'
import type { FeedEvent } from '../net/useRoom.js'
import { CardBanner, Feed, describe as narrate } from './Feed.js'

const NAMES: Record<string, string> = { p0: 'Ann', p1: 'Bo' }
const nameOf = (id: string): string => NAMES[id] ?? '—'
const say = (event: EventView): string | null => narrate(event, nameOf)

let nextId = 0
const feedOf = (...events: EventView[]): FeedEvent[] => events.map(event => ({ id: nextId++, event }))
const render = (feed: FeedEvent[]): string => renderToStaticMarkup(createElement(CardBanner, { feed, nameOf }))
const turnTo = (player: string): EventView => ({ t: 'turnChanged', player })
/** What the banner says, or null when there is none — the banner alone, never a toast that reads alike. */
const bannerIn = (html: string): string | null => /<div class="card-banner">([^<]*)<\/div>/.exec(html)?.[1] ?? null

suite('narrating a player leaving', () => {
  it('says a player who closed their tab left the game', () => {
    expect(say({ t: 'playerDropped', player: 'p1', reason: 'disconnected', cards: 5 })).toBe(
      'Bo left the game',
    )
  })

  it('says a player the clock gave up on was dropped — they did not choose to go', () => {
    expect(say({ t: 'playerDropped', player: 'p1', reason: 'timeouts', cards: 5 })).toBe(
      'Bo was dropped from the game',
    )
  })

  it('counts a timeout towards the limit, so nobody is surprised by the third', () => {
    const timedOut = { t: 'timedOut', player: 'p1', phase: 'awaitingPlay' } as const
    expect(say({ ...timedOut, strikes: 1, limit: 3 })).toBe('Bo ran out of time (1 of 3)')
    expect(say({ ...timedOut, strikes: 3, limit: 3 })).toBe('Bo ran out of time (3 of 3)')
  })

  it('does not count towards a limit the room has switched off', () => {
    expect(say({ t: 'timedOut', player: 'p1', phase: 'awaitingPlay', strikes: 4, limit: 0 })).toBe(
      'Bo ran out of time',
    )
  })

  it('tells the target of a wild draw that it is off when the player who played it leaves', () => {
    expect(say({ t: 'challengeVoided', challenger: 'p0' })).toBe('The draw is off — Ann plays on')
  })
})

/**
 * The FLIP banner is the loud one: the whole table has just turned over, and every hand with it.
 * It has to fire on every Flip — and a Flip is never the last thing its own action does.
 */
suite('announcing a Flip', () => {
  const face: Face = { kind: 'number', color: 'pink', value: 3 }
  const playedFlip: EventView = {
    t: 'cardPlayed',
    player: 'p0',
    card: 'k0',
    face: { kind: 'flip', color: 'red' },
    declaredColor: null,
  }
  const flippedTo = (side: 'light' | 'dark'): EventView => ({ t: 'flipped', side, newTop: 'k1', face })

  it('shows the banner for an ordinary Flip, where the turn moves on in the same action', () => {
    expect(render(feedOf(playedFlip, flippedTo('dark'), turnTo('p1')))).toContain('FLIP — now the dark side')
  })

  it('still shows it when the Flip turned up a wild and the table is waiting on a colour', () => {
    expect(render(feedOf(playedFlip, flippedTo('dark')))).toContain('FLIP — now the dark side')
  })

  it('announces the newest Flip when the table is flipped straight back', () => {
    const html = render(feedOf(playedFlip, flippedTo('dark'), turnTo('p1'), playedFlip, flippedTo('light'), turnTo('p0')))
    expect(html).toContain('FLIP — now the light side')
    expect(html).not.toContain('FLIP — now the dark side')
  })

  it('shows no banner when nothing has flipped', () => {
    expect(bannerIn(render(feedOf(turnTo('p1'))))).toBeNull()
  })
})

/**
 * Every other action card gets the same announcement: the card's name, and who it landed on. A Skip
 * or a Draw Five changes whose move it is without that player doing anything, and the banner is what
 * tells them — and the rest of the table — why the turn just jumped.
 */
suite('announcing an action card', () => {
  const played = (kind: Kind, color: Color | null = 'red', declaredColor: Color | null = null): EventView => ({
    t: 'cardPlayed',
    player: 'p0',
    card: 'k0',
    face: kind === 'number' ? { kind, color, value: 3 } : { kind, color },
    declaredColor,
  })
  const opened = (kind: Kind, color: Color | null = 'red'): EventView => ({
    t: 'roundStarted',
    round: 2,
    dealer: 'p0',
    starter: 'p1',
    opening: 'k0',
    face: kind === 'number' ? { kind, color, value: 3 } : { kind, color },
  })
  const dealt: EventView = { t: 'handsDealt', count: 7 }
  const skipped = (player: string): EventView => ({ t: 'skipped', player })
  const drew = (player: string, count: number): EventView => ({ t: 'cardsDrawn', player, count, cards: [] })
  const reversed: EventView = { t: 'directionChanged', direction: -1 }
  const chose = (color: Color): EventView => ({ t: 'colorChosen', player: 'p0', color })
  const challengeOpen = (kind: 'wildDraw2' | 'wildDrawColor'): EventView => ({
    t: 'challengeOpened',
    challenger: 'p1',
    accused: 'p0',
    kind,
  })
  const exhausted: EventView = { t: 'pilesExhausted' }
  const banner = (...events: EventView[]): string | null => bannerIn(render(feedOf(...events)))

  it('names the player a Skip lands on', () => {
    expect(banner(played('skip'), skipped('p1'), turnTo('p0'))).toBe('SKIP — Bo misses a turn')
  })

  it('says play now runs the other way for a Reverse', () => {
    expect(banner(played('reverse'), reversed, turnTo('p1'))).toBe('REVERSE — now the other way')
  })

  it('names who a Reverse skips at a table of two, where that is all it does', () => {
    expect(banner(played('reverse'), reversed, skipped('p1'), turnTo('p0'))).toBe('REVERSE — Bo misses a turn')
  })

  it('says who draws for a Draw One', () => {
    expect(banner(played('draw1'), drew('p1', 1), skipped('p1'), turnTo('p0'))).toBe('DRAW ONE — Bo draws 1')
  })

  it('says who draws for a Draw Five', () => {
    expect(banner(played('draw5', 'teal'), drew('p1', 5), skipped('p1'), turnTo('p0'))).toBe('DRAW FIVE — Bo draws 5')
  })

  it('counts the cards that were actually drawn when the piles ran short', () => {
    expect(banner(played('draw5', 'teal'), drew('p1', 3), exhausted, skipped('p1'), turnTo('p0'))).toBe(
      'DRAW FIVE — Bo draws 3',
    )
  })

  it('falls back to the lost turn when there was nothing left to draw', () => {
    expect(banner(played('draw5', 'teal'), exhausted, skipped('p1'), turnTo('p0'))).toBe('DRAW FIVE — Bo misses a turn')
  })

  it('does not borrow a draw from a later turn', () => {
    // Nothing to draw for the Draw One; two turns on, the discard has been reshuffled and Bo draws.
    expect(
      banner(
        played('draw1'),
        exhausted,
        skipped('p1'),
        turnTo('p0'),
        played('number'),
        turnTo('p1'),
        { t: 'reshuffled', count: 1 },
        drew('p1', 1),
        { t: 'passed', player: 'p1' },
        turnTo('p0'),
      ),
    ).toBe('DRAW ONE — Bo misses a turn')
  })

  it('says who plays again after a Skip Everyone', () => {
    expect(banner(played('skipEveryone', 'teal'), { t: 'skippedEveryone', by: 'p0' }, turnTo('p0'))).toBe(
      'SKIP EVERYONE — Ann plays again',
    )
  })

  it('names the colour a Wild declares', () => {
    expect(banner(played('wild', null, 'blue'), chose('blue'), turnTo('p1'))).toBe('WILD — now blue')
  })

  it('says who may challenge a Wild Draw Two', () => {
    expect(banner(played('wildDraw2', null, 'green'), chose('green'), challengeOpen('wildDraw2'))).toBe(
      'WILD DRAW TWO — Bo may challenge',
    )
  })

  it('does not reword a Wild Draw Two under the reader once the challenge is answered', () => {
    expect(
      banner(
        played('wildDraw2', null, 'green'),
        chose('green'),
        challengeOpen('wildDraw2'),
        { t: 'drawAccepted', player: 'p1' },
        drew('p1', 2),
        turnTo('p0'),
      ),
    ).toBe('WILD DRAW TWO — Bo may challenge')
  })

  it('says who draws for a Wild Draw Two in a room that plays without challenges', () => {
    expect(banner(played('wildDraw2', null, 'green'), chose('green'), drew('p1', 2), skipped('p1'), turnTo('p0'))).toBe(
      'WILD DRAW TWO — Bo draws 2',
    )
  })

  it('says who may challenge a Wild Draw Color', () => {
    expect(banner(played('wildDrawColor', null, 'pink'), chose('pink'), challengeOpen('wildDrawColor'))).toBe(
      'WILD DRAW COLOR — Bo may challenge',
    )
  })

  it('says how many a Wild Draw Color cost in a room that plays without challenges', () => {
    expect(
      banner(played('wildDrawColor', null, 'pink'), chose('pink'), drew('p1', 4), skipped('p1'), turnTo('p0')),
    ).toBe('WILD DRAW COLOR — Bo draws 4')
  })

  it('says nothing for a number card', () => {
    expect(banner(played('number'), turnTo('p1'))).toBeNull()
  })

  it('announces the newest action card', () => {
    expect(banner(played('skip'), skipped('p1'), turnTo('p0'), played('reverse'), reversed, turnTo('p1'))).toBe(
      'REVERSE — now the other way',
    )
  })

  it('leaves the announcement as it was when a number card follows', () => {
    expect(banner(played('skip'), skipped('p1'), turnTo('p0'), played('number'), turnTo('p1'))).toBe(
      'SKIP — Bo misses a turn',
    )
  })

  it('announces an action card turned up to open the round, which nobody played', () => {
    expect(banner(opened('skip'), dealt, skipped('p1'), turnTo('p0'))).toBe('SKIP — Bo misses a turn')
  })

  it('says who picks the colour when a Wild opens the round', () => {
    expect(banner(opened('wild', null), dealt)).toBe('WILD — Bo picks the colour')
  })

  it('says nothing when a number opens the round', () => {
    expect(banner(opened('number'), dealt, turnTo('p1'))).toBeNull()
  })

  it('is not part of the toasts, so each screen can stand it clear of its own buttons', () => {
    const toasts = renderToStaticMarkup(
      createElement(Feed, { feed: feedOf(played('skip'), skipped('p1'), turnTo('p0')), nameOf }),
    )
    expect(toasts).toContain('Bo was skipped')
    expect(bannerIn(toasts)).toBeNull()
  })
})
