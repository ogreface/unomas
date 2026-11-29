/**
 * On a big screen your eyes are on your own cards, not on the turn order along the top. So the hand
 * itself has to say when the table is waiting on you.
 */

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CardView } from '@flipside/engine'
import { Hand } from './Hand.js'

const cards: CardView[] = [
  { key: 'k1', face: { kind: 'number', color: 'red', value: 3 } },
  { key: 'k2', face: { kind: 'skip', color: 'blue' } },
]

/** The other side of the same two cards, as the server sends them: same order, same keys. */
const backs: CardView[] = [
  { key: 'k1', face: { kind: 'number', color: 'pink', value: 9 } },
  { key: 'k2', face: { kind: 'wild', color: null } },
]

function render(patch: { yourMove: boolean; canPlay?: boolean; backs?: CardView[] }): string {
  return renderToStaticMarkup(
    createElement(Hand, {
      cards,
      backs: patch.backs ?? backs,
      side: 'light',
      legalPlays: ['k1'],
      canPlay: patch.canPlay ?? patch.yourMove,
      yourMove: patch.yourMove,
      onPlay: () => {},
    }),
  )
}

describe('the hand, when the table is waiting on you', () => {
  it('is framed and says it is your turn', () => {
    const html = render({ yourMove: true })
    expect(html).toContain('hand__fan--turn')
    expect(html).toContain('Your turn')
  })

  it('is left unframed while somebody else is playing', () => {
    const html = render({ yourMove: false })
    expect(html).not.toContain('hand__fan--turn')
    expect(html).not.toContain('Your turn')
  })

  it('is framed for a decision that is yours even though no card can be played — a challenge', () => {
    const html = render({ yourMove: true, canPlay: false })
    expect(html).toContain('hand__fan--turn')
    expect(html).not.toContain('hand__slot--playable')
  })
})

/**
 * A Flip turns your whole hand over, and whether to play one depends on what is on the back. Around
 * a table you would just look; here the back of each card rides above it, all the time.
 */
describe('the other side of your cards', () => {
  /** The cards drawn in the strip of backs, as (side, label) pairs in document order. */
  function backsIn(html: string): Array<[string, string]> {
    const strip = html.slice(html.indexOf('hand__backs'), html.indexOf('hand__slot'))
    return [...strip.matchAll(/data-side="(\w+)"[^>]*>\s*<svg[^>]*aria-label="([^"]+)"/g)].map(m => [m[1]!, m[2]!])
  }

  it('shows the back of every card, in hand order, drawn as the side it belongs to', () => {
    expect(backsIn(render({ yourMove: false }))).toEqual([
      ['dark', 'pink 9'],
      ['dark', 'wild wild'],
    ])
  })

  it('pairs each back with its own card by key, not by position', () => {
    const shuffled = [backs[1]!, backs[0]!]
    expect(backsIn(render({ yourMove: false, backs: shuffled })).map(([, label]) => label)).toEqual([
      'pink 9',
      'wild wild',
    ])
  })

  it('lifts a back along with the playable card it belongs to', () => {
    const html = render({ yourMove: true })
    expect(html.match(/hand__back--lifted/g)).toHaveLength(1)
  })

  it('draws no strip at all when the backs are not known', () => {
    expect(render({ yourMove: false, backs: [] })).not.toContain('hand__backs')
  })
})
