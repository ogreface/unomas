import { useCallback, useState } from 'react'
import { otherSide, playerToActInView } from '@flipside/engine'
import { useRoom } from '../net/useRoom.js'
import { Card } from './Card.js'
import { CardBanner, Feed } from './Feed.js'
import { GameLog, GameLogToggle } from './GameLog.js'
import { SideBadge } from './SideBadge.js'
import { TurnClock, useTurnClock } from './TurnClock.js'
import { NextFlag, TurnOrder } from './TurnOrder.js'
import { upNext } from '../lib/turnOrder.js'

/**
 * The table view — read-only, built for a shared screen on the call. Deliberately *not* a player's
 * view: it shows only what is on the table (piles, turn order and direction, hand counts) plus the
 * dark faces everyone can already see. It never reveals a hand's active faces, so it is safe to
 * project.
 */
export function Table({ code }: { code: string }) {
  const room = useRoom({ code, role: 'spectator', nickname: 'Table', enabled: true })
  const table = room.table
  // Stable between snapshots, so the game log (memoised) is not rebuilt on every tick of the clock.
  const players = table?.players
  const nameOf = useCallback((id: string) => players?.find(p => p.id === id)?.name ?? '—', [players])
  const clock = useTurnClock(room.timer)
  const [logOpen, setLogOpen] = useState(false)
  const closeLog = useCallback(() => setLogOpen(false), [])

  if (!table) {
    return (
      <main className="screen screen--center table-screen">
        <div className="panel">
          <h1 className="brand">Flipside</h1>
          <p className="muted">
            Room <strong>{code}</strong> — {room.status === 'open' ? 'waiting for the game to start…' : 'connecting…'}
          </p>
        </div>
      </main>
    )
  }

  const inactive = otherSide(table.side)
  // The highlighted seat is whoever the table is waiting on, which a challenge makes somebody other
  // than the player at the turn — the same reading the clock is armed from.
  const toAct = playerToActInView(table)
  const next = upNext(table)

  return (
    <main className="table-screen" data-side={table.side}>
      <header className="table-head">
        <span className="room-code">{code}</span>
        <SideBadge side={table.side} />
        {table.activeColor && (
          <span className="active-color-tag" title="The colour in play right now">
            <span
              className="active-color"
              style={{ background: `var(--ink-${table.activeColor})`, color: `var(--ink-${table.activeColor})` }}
            />
            {table.activeColor}
          </span>
        )}
        {clock && (
          <span className="table-clock">
            <TurnClock clock={clock} label={nameOf(clock.timer.player)} size={64} />
            <span className="table-clock__who">{nameOf(clock.timer.player)} to move</span>
          </span>
        )}
        <GameLogToggle open={logOpen} onToggle={() => setLogOpen(open => !open)} />
      </header>

      <TurnOrder
        players={table.players}
        direction={table.direction}
        toAct={toAct}
        next={next}
        className="table-players"
      >
        {p => (
          <div
            className={`table-player${p.id === toAct ? ' table-player--turn' : ''}${p.id === next ? ' table-player--next' : ''}${p.dropped ? ' table-player--out' : ''}`}
          >
            {p.id === next && <NextFlag />}
            <div className="table-player__head">
              <span className="seat-dot" data-seat={p.seat} />
              <span className="table-player__name">{p.name}</span>
              <span className="table-player__score">{p.score}</span>
              {p.dropped ? (
                <span className="tag tag--out">left</span>
              ) : (
                <span className="seat__count">{p.handCount}</span>
              )}
              {clock?.timer.player === p.id && <TurnClock clock={clock} label={p.name} size={32} />}
              {p.saidUno && <span className="tag tag--uno">UNO</span>}
            </div>
            <div className="seat__hand">
              {p.visible.map((c, i) => (
                <span key={c.key || i} className="mini-card" style={{ marginLeft: i === 0 ? 0 : -20 }}>
                  <Card face={c.face} side={inactive} width={40} />
                </span>
              ))}
            </div>
          </div>
        )}
      </TurnOrder>

      <section className="table-center">
        <div className="pile">
          <div className="pile__label">Draw · {table.drawPile.count}</div>
          {table.drawPile.peek ? (
            <Card face={table.drawPile.peek.face} side={inactive} width={130} />
          ) : (
            <div className="pile__empty">empty</div>
          )}
        </div>
        <div className="pile">
          <div className="pile__label">Discard · {table.discard.count}</div>
          <Card face={table.discard.top.face} side={table.side} width={130} />
        </div>
        <CardBanner feed={room.feed} nameOf={nameOf} />
      </section>

      <Feed feed={room.feed} nameOf={nameOf} />
      {logOpen && <GameLog log={room.log} nameOf={nameOf} onClose={closeLog} />}
    </main>
  )
}
