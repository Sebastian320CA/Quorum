import type { ElectionResults } from '@quorum/shared';
import { percent } from '../lib/format';

interface Props {
  results: ElectionResults;
  position?: string;
}

export function ResultsView({ results, position }: Props) {
  const { candidates, blankVotes, totalVotes, winnerIds, isTie, totalCodes, usedCodes } = results;
  const winners = candidates.filter((c) => winnerIds.includes(c.id));
  const maxVotes = Math.max(1, ...candidates.map((c) => c.votes), blankVotes);
  const blankWins = totalVotes > 0 && winners.length > 0 && blankVotes > winners[0]!.votes;

  let banner: { title: string; subtitle: string } | null = null;
  if (totalVotes === 0) {
    banner = { title: 'Sin votos emitidos', subtitle: 'Nadie votó durante el período de la elección.' };
  } else if (isTie) {
    banner = {
      title: `Empate: ${winners.map((w) => w.name).join(' · ')}`,
      subtitle: `${winners[0]!.votes} votos cada uno${position ? ` · ${position}` : ''}`,
    };
  } else if (winners[0]) {
    banner = {
      title: winners[0].name,
      subtitle: `${winners[0].votes} de ${totalVotes} votos (${percent(winners[0].votes, totalVotes)}%)${
        position ? ` · ${position}` : ''
      }`,
    };
  }

  const sorted = [...candidates].sort((a, b) => b.votes - a.votes);

  return (
    <section className="results" aria-label="Resultados oficiales">
      {banner && (
        <div className="winner glass">
          <span className="eyebrow">{isTie ? 'Resultado' : totalVotes === 0 ? 'Resultado' : 'Ganador'}</span>
          <h3>{banner.title}</h3>
          <p>{banner.subtitle}</p>
          {blankWins && (
            <p className="note-warn">El voto en blanco superó al candidato con más votos.</p>
          )}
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
                  {isWinner && <em className="chip chip-win">{isTie ? 'Empate' : 'Ganador'}</em>}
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
            <span className="bar-name">Voto en blanco</span>
            <span className="bar-val">
              <strong>{blankVotes}</strong> · {percent(blankVotes, totalVotes)}%
            </span>
          </div>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${(blankVotes / maxVotes) * 100}%` }} />
          </div>
        </div>
      </div>

      <dl className="stats">
        <div>
          <dt>Votos emitidos</dt>
          <dd>{totalVotes}</dd>
        </div>
        <div>
          <dt>Habilitados</dt>
          <dd>{totalCodes}</dd>
        </div>
        <div>
          <dt>Participación</dt>
          <dd>{percent(usedCodes, totalCodes)}%</dd>
        </div>
      </dl>
    </section>
  );
}
