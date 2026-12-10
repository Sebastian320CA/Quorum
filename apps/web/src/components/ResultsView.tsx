import type { ElectionResults, PositionResults } from '@quorum/shared';
import { useI18n } from '../i18n';
import { percent } from '../lib/format';

function PositionBlock({ p, showTitle }: { p: PositionResults; showTitle: boolean }) {
  const { t } = useI18n();
  const { candidates, blankVotes, totalVotes, winnerIds, isTie } = p;
  const winners = candidates.filter((c) => winnerIds.includes(c.id));
  const maxVotes = Math.max(1, ...candidates.map((c) => c.votes), blankVotes);
  const blankWins = totalVotes > 0 && winners.length > 0 && blankVotes > winners[0]!.votes;

  let banner: { title: string; subtitle: string } | null = null;
  if (totalVotes === 0) {
    banner = { title: t('res.none'), subtitle: t('res.noneText') };
  } else if (isTie) {
    banner = {
      title: t('res.tie', { names: winners.map((w) => w.name).join(' · ') }),
      subtitle: t('res.tieSub', { n: winners[0]!.votes }),
    };
  } else if (winners[0]) {
    banner = {
      title: winners[0].name,
      subtitle: t('res.winnerSub', {
        n: winners[0].votes,
        total: totalVotes,
        pct: percent(winners[0].votes, totalVotes),
      }),
    };
  }

  const sorted = [...candidates].sort((a, b) => b.votes - a.votes);

  return (
    <section className="results-position" aria-label={p.title}>
      {showTitle && <h3 className="results-position-title">{p.title}</h3>}
      {banner && (
        <div className="winner glass">
          <span className="eyebrow">{isTie || totalVotes === 0 ? t('res.label') : t('res.labelWinner')}</span>
          <h3>{banner.title}</h3>
          <p>{banner.subtitle}</p>
          {blankWins && <p className="note-warn">{t('res.blankBeat')}</p>}
        </div>
      )}

      <div className="bars">
        {sorted.map((c) => {
          const isWinner = winnerIds.includes(c.id);
          return (
            <div className={`bar-row${isWinner ? ' is-winner' : ''}`} key={c.id}>
              <div className="bar-head">
                <span className="bar-name">
                  {c.name}
                  {isWinner && <em className="chip chip-win">{isTie ? t('res.chipTie') : t('res.chipWinner')}</em>}
                </span>
                <span className="bar-val">
                  <strong>{c.votes}</strong> · {percent(c.votes, totalVotes)}%
                </span>
              </div>
              <div className="bar-track">
                <div className="bar-fill" style={{ width: `${(c.votes / maxVotes) * 100}%` }} />
              </div>
            </div>
          );
        })}
        <div className="bar-row is-blank">
          <div className="bar-head">
            <span className="bar-name">{t('res.blank')}</span>
            <span className="bar-val">
              <strong>{blankVotes}</strong> · {percent(blankVotes, totalVotes)}%
            </span>
          </div>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${(blankVotes / maxVotes) * 100}%` }} />
          </div>
        </div>
      </div>
    </section>
  );
}

export function ResultsView({ results }: { results: ElectionResults }) {
  const { t } = useI18n();
  const multiple = results.positions.length > 1;
  return (
    <section className="results" aria-label={t('res.aria')}>
      {results.positions.map((p) => (
        <PositionBlock key={p.id} p={p} showTitle />
      ))}
      <dl className="stats">
        <div>
          <dt>{t('res.total')}</dt>
          <dd>{results.ballotsCast}</dd>
        </div>
        <div>
          <dt>{t('res.eligible')}</dt>
          <dd>{results.totalCodes}</dd>
        </div>
        <div>
          <dt>{t('res.turnout')}</dt>
          <dd>{percent(results.usedCodes, results.totalCodes)}%</dd>
        </div>
      </dl>
      {multiple && <p className="muted small center-text">{t('res.perPositionNote')}</p>}
    </section>
  );
}
