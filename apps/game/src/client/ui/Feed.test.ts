/**
 * The feed is how the table finds out *why* something happened, and a player disappearing is the
 * case where that matters most: a hand of cards vanishes and the turn jumps, with nobody there to
 * say what they did. These are the three lines that explain it.
 */

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe as suite, expect, it } from 'vitest'
import type { EventView, Face } from '@flipside/engine'
import type { FeedEvent } from '../net/useRoom.js'
import { Feed, describe as narrate } from './Feed.js'

const NAMES: Record<string, string> = { p0: 'Ann', p1: 'Bo' }
const nameOf = (id: string): string => NAMES[id] ?? '—'
const say = (event: EventView): string | null => narrate(event, nameOf)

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
  let nextId = 0
  const feedOf = (...events: EventView[]): FeedEvent[] => events.map(event => ({ id: nextId++, event }))
  const render = (feed: FeedEvent[]): string => renderToStaticMarkup(createElement(Feed, { feed, nameOf }))

  const face: Face = { kind: 'number', color: 'pink', value: 3 }
  const playedFlip: EventView = {
    t: 'cardPlayed',
    player: 'p0',
    card: 'k0',
    face: { kind: 'flip', color: 'red' },
    declaredColor: null,
  }
  const flippedTo = (side: 'light' | 'dark'): EventView => ({ t: 'flipped', side, newTop: 'k1', face })
  const turnTo = (player: string): EventView => ({ t: 'turnChanged', player })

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
    expect(render(feedOf(turnTo('p1')))).not.toContain('flip-banner')
  })
})
