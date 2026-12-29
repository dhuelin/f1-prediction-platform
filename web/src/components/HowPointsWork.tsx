import type { LeagueScoringConfig } from '@/api/types'
import { useT } from '@/i18n'
import { activeBetRules, hasSafetyCarBets, offsetTiers, workedExample } from '@/lib/scoring'

/** "How points work" for one league's rules (#217). */
export function HowPointsWork({ config }: { config: LeagueScoringConfig }) {
  const t = useT()
  const pts = (n: number) => t('howPoints.pts', { count: n })
  const tiers = offsetTiers(config)
  const bets = activeBetRules(config)
  const example = workedExample(config)

  return (
    <div className="space-y-5 text-sm text-text-secondary">
      <section>
        <h3 className="mb-1 font-semibold text-text-primary">{t('howPoints.topN', { depth: config.predictionDepth })}</h3>
        <p>{t('howPoints.topNIntro', { depth: config.predictionDepth })}</p>
        <ul className="mt-2 space-y-1">
          <li><span className="text-text-primary font-medium">{pts(config.exactPositionPoints)}</span> {t('howPoints.exact')}</li>
          {tiers.map((tier, i) => (
            <li key={tier.offset}>
              <span className="text-text-primary font-medium">{pts(tier.points)}</span>{' '}
              {i === 0 || tiers[i - 1].offset + 1 === tier.offset
                ? t('howPoints.off', { places: tier.offset })
                : t('howPoints.offRange', { from: tiers[i - 1].offset + 1, to: tier.offset })}
            </li>
          ))}
          <li>
            <span className="text-text-primary font-medium">{pts(config.inRangePoints)}</span>{' '}
            {t('howPoints.inRange', { depth: config.predictionDepth })}
          </li>
          <li><span className="text-text-primary font-medium">{pts(0)}</span> {t('howPoints.zero')}</li>
        </ul>
      </section>

      <section>
        <h3 className="mb-2 font-semibold text-text-primary">{t('howPoints.example')}</h3>
        <table className="w-full text-left">
          <caption className="sr-only">{t('howPoints.tableCaption')}</caption>
          <thead className="text-xs text-text-muted">
            <tr>
              <th scope="col" className="py-1 font-medium">{t('howPoints.colPick')}</th>
              <th scope="col" className="py-1 font-medium">{t('howPoints.colFinished')}</th>
              <th scope="col" className="py-1 font-medium">{t('howPoints.colWhy')}</th>
              <th scope="col" className="py-1 text-right font-medium">{t('howPoints.colPoints')}</th>
            </tr>
          </thead>
          <tbody>
            {example.rows.map((r) => (
              <tr key={r.driver} className="border-t border-border">
                <td className="py-1.5 text-text-primary">{t('howPoints.place', { position: r.predicted })} {r.driver}</td>
                <td className="py-1.5">{r.actual === null ? t('howPoints.dnf') : t('howPoints.place', { position: r.actual })}</td>
                <td className="py-1.5">{t(r.why.id, r.why.values)}</td>
                <td className="py-1.5 text-right tabular-nums text-text-primary">{r.points}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-border font-semibold text-text-primary">
              <th scope="row" colSpan={3} className="py-1.5 text-left">{t('howPoints.total')}</th>
              <td className="py-1.5 text-right tabular-nums">{example.total}</td>
            </tr>
          </tfoot>
        </table>
      </section>

      {bets.length > 0 && (
        <section>
          <h3 className="mb-1 font-semibold text-text-primary">{t('howPoints.bets')}</h3>
          <p>
            {t('howPoints.betsIntro', { multiplier: Number(config.betMultiplier) })}
            {config.maxStakePerBet != null && ` ${t('howPoints.maxStake', { points: pts(config.maxStakePerBet) })}`}
          </p>
          <ul className="mt-2 space-y-1">
            {bets.map((b) => (
              <li key={b.key}><span className="text-text-primary font-medium">{t(b.label)}:</span> {t(b.hint)}</li>
            ))}
          </ul>
          {hasSafetyCarBets(config) && (
            <p className="mt-2 text-xs text-text-muted">{t('howPoints.scVoid')}</p>
          )}
        </section>
      )}

      <section>
        <h3 className="mb-1 font-semibold text-text-primary">{t('howPoints.sprints')}</h3>
        <p>
          {t(config.sprintScoringEnabled ? 'howPoints.sprintsOn' : 'howPoints.sprintsOff')} {t('howPoints.oddRaces')}
        </p>
      </section>

      {config.seasonPicksEnabled !== false && (
        <section>
          <h3 className="mb-1 font-semibold text-text-primary">{t('howPoints.seasonPicks')}</h3>
          <p>{t('howPoints.seasonPicksBody', { points: config.seasonPickPoints ?? 20 })}</p>
        </section>
      )}
    </div>
  )
}
