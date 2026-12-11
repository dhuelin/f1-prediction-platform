import type { LeagueScoringConfig } from '@/api/types'
import { activeBetRules, hasSafetyCarBets, offsetTiers, workedExample } from '@/lib/scoring'

const pts = (n: number) => `${n} pt${n === 1 ? '' : 's'}`

/** "How points work" for one league's rules (#217). */
export function HowPointsWork({ config }: { config: LeagueScoringConfig }) {
  const tiers = offsetTiers(config)
  const bets = activeBetRules(config)
  const example = workedExample(config)
  const multiplier = Number(config.betMultiplier)

  return (
    <div className="space-y-5 text-sm text-text-secondary">
      <section>
        <h3 className="mb-1 font-semibold text-text-primary">Your top {config.predictionDepth}</h3>
        <p>
          Rank the drivers you think finish in the top {config.predictionDepth}. Your prediction locks when qualifying
          starts. Each pick scores on its own:
        </p>
        <ul className="mt-2 space-y-1">
          <li><span className="text-text-primary font-medium">{pts(config.exactPositionPoints)}</span> for the exact position</li>
          {tiers.map((t, i) => (
            <li key={t.offset}>
              <span className="text-text-primary font-medium">{pts(t.points)}</span>{' '}
              {i === 0 || tiers[i - 1].offset + 1 === t.offset
                ? `when ${t.offset} place${t.offset === 1 ? '' : 's'} off`
                : `when ${tiers[i - 1].offset + 1} to ${t.offset} places off`}
            </li>
          ))}
          <li>
            <span className="text-text-primary font-medium">{pts(config.inRangePoints)}</span>{' '}
            when further off, but the driver still finishes in the top {config.predictionDepth}
          </li>
          <li><span className="text-text-primary font-medium">0 pts</span> otherwise, or if the driver doesn’t finish</li>
        </ul>
      </section>

      <section>
        <h3 className="mb-2 font-semibold text-text-primary">Example</h3>
        <table className="w-full text-left">
          <caption className="sr-only">Example picks and points</caption>
          <thead className="text-xs text-text-muted">
            <tr>
              <th scope="col" className="py-1 font-medium">Pick</th>
              <th scope="col" className="py-1 font-medium">Finished</th>
              <th scope="col" className="py-1 font-medium">Why</th>
              <th scope="col" className="py-1 text-right font-medium">Points</th>
            </tr>
          </thead>
          <tbody>
            {example.rows.map((r) => (
              <tr key={r.driver} className="border-t border-border">
                <td className="py-1.5 text-text-primary">P{r.predicted} {r.driver}</td>
                <td className="py-1.5">{r.actual === null ? 'DNF' : `P${r.actual}`}</td>
                <td className="py-1.5">{r.why}</td>
                <td className="py-1.5 text-right tabular-nums text-text-primary">{r.points}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-border font-semibold text-text-primary">
              <th scope="row" colSpan={3} className="py-1.5 text-left">Total</th>
              <td className="py-1.5 text-right tabular-nums">{example.total}</td>
            </tr>
          </tfoot>
        </table>
      </section>

      {bets.length > 0 && (
        <section>
          <h3 className="mb-1 font-semibold text-text-primary">Bonus bets</h3>
          <p>
            Stake points from your balance in this league (you can’t stake more than you have). If the bet wins, you
            win the stake × {multiplier} (rounded down); if it loses, you lose the stake.
            {config.maxStakePerBet != null && ` You can stake at most ${pts(config.maxStakePerBet)} per bet.`}
          </p>
          <ul className="mt-2 space-y-1">
            {bets.map((b) => (
              <li key={b.key}><span className="text-text-primary font-medium">{b.label}:</span> {b.hint}</li>
            ))}
          </ul>
          {hasSafetyCarBets(config) && (
            <p className="mt-2 text-xs text-text-muted">If the safety-car data isn’t available, safety-car bets are void: nothing won or lost.</p>
          )}
        </section>
      )}

      <section>
        <h3 className="mb-1 font-semibold text-text-primary">Sprints and odd races</h3>
        <p>
          {config.sprintScoringEnabled
            ? 'Sprint weekends have their own prediction, scored the same way and locking at sprint qualifying.'
            : 'This league doesn’t score sprints.'}{' '}
          A race stopped early can score half points; a cancelled race scores nothing.
        </p>
      </section>

      {config.seasonPicksEnabled !== false && (
        <section>
          <h3 className="mb-1 font-semibold text-text-primary">Season picks</h3>
          <p>
            Before the opener’s qualifying, pick the top 3 of the drivers’ and constructors’ championships.
            After the last race, each pick in its exact place scores {config.seasonPickPoints ?? 20} points,
            and half that if they finished in the top 3 in another place.
          </p>
        </section>
      )}
    </div>
  )
}
