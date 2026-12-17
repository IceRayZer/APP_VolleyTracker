import { useState } from 'react';
import type { CaseSaison } from '../../lib/synthese/calcul';
import { SUJET_LABELS, type Sujet } from '../../lib/data/vocab';

/**
 * La frise de la saison : un sujet par ligne, un mois par colonne. La couleur dit si c'était
 * plutôt réussi (bleu) ou difficile (rouge), le signe dans la case le redit, le détail s'affiche
 * au toucher, et la même chose existe en tableau.
 */

function nomMois(mois: string, long = false): string {
  const [y, m] = mois.split('-').map(Number) as [number, number];
  return new Intl.DateTimeFormat('fr-FR', { month: long ? 'long' : 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1))).replace('.', '');
}

export function niveau(score: number | null): { fond: string; encre: string; signe: string; mot: string } {
  if (score === null) return { fond: 'transparent', encre: 'var(--vt-muted)', signe: '', mot: 'pas de note' };
  if (score >= 0.5) return { fond: 'var(--vt-div-pos-fort)', encre: 'var(--vt-div-encre-fort)', signe: '++', mot: 'réussi' };
  if (score >= 0.1) return { fond: 'var(--vt-div-pos)', encre: 'var(--vt-text)', signe: '+', mot: 'plutôt réussi' };
  if (score > -0.1) return { fond: 'var(--vt-div-neutre)', encre: 'var(--vt-text)', signe: '=', mot: 'partagé' };
  if (score > -0.5) return { fond: 'var(--vt-div-neg)', encre: 'var(--vt-text)', signe: '−', mot: 'plutôt difficile' };
  return { fond: 'var(--vt-div-neg-fort)', encre: 'var(--vt-div-encre-fort)', signe: '−−', mot: 'difficile' };
}

export function FriseSaison({ mois, lignes }: { mois: string[]; lignes: Array<{ sujet: Sujet; cases: CaseSaison[] }> }) {
  const [choix, setChoix] = useState<{ sujet: Sujet; c: CaseSaison } | null>(null);
  const [tableau, setTableau] = useState(false);
  if (lignes.length === 0) return null;
  return (
    <figure className="m-0 flex flex-col gap-3" data-testid="frise">
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex flex-wrap items-center gap-2 text-xs text-soft">
          {[1, 0.3, 0, -0.3, -1].map((s) => {
            const n = niveau(s);
            return (
              <span key={s} className="flex items-center gap-1">
                <span aria-hidden="true" className="flex h-4 w-5 items-center justify-center rounded text-[10px] font-semibold" style={{ background: n.fond, color: n.encre }}>
                  {n.signe}
                </span>
                {n.mot}
              </span>
            );
          })}
        </span>
        <button type="button" className="min-h-11 text-sm font-semibold text-accent-ink" aria-pressed={tableau} onClick={() => setTableau((t) => !t)}>
          {tableau ? 'Voir la frise' : 'Voir en tableau'}
        </button>
      </figcaption>
      {tableau ? (
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1.5 font-medium">Sujet</th>
              {mois.map((m) => (
                <th key={m} className="py-1.5 text-right font-medium capitalize">
                  {nomMois(m)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {lignes.map((l) => (
              <tr key={l.sujet} className="border-t border-line">
                <td className="py-1.5">{SUJET_LABELS[l.sujet]}</td>
                {l.cases.map((c) => (
                  <td key={c.mois} className="py-1.5 text-right">
                    {c.score === null ? '–' : `${c.score > 0 ? '+' : ''}${c.score.toLocaleString('fr-FR')} (${c.mentions})`}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="grid gap-[2px]" style={{ gridTemplateColumns: `minmax(92px, 1.4fr) repeat(${mois.length}, minmax(0, 1fr))` }}>
          <span />
          {mois.map((m) => (
            <span key={m} className="pb-1 text-center text-xs text-muted capitalize">
              {nomMois(m)}
            </span>
          ))}
          {lignes.map((l) => (
            <div key={l.sujet} className="contents">
              <span className="flex items-center pr-2 text-sm leading-tight text-soft">{SUJET_LABELS[l.sujet]}</span>
              {l.cases.map((c) => {
                const n = niveau(c.score);
                const actif = choix?.sujet === l.sujet && choix.c.mois === c.mois;
                return (
                  <button
                    key={c.mois}
                    type="button"
                    aria-label={`${SUJET_LABELS[l.sujet]}, ${nomMois(c.mois, true)} : ${c.mentions ? `${n.mot}, ${c.mentions} mention${c.mentions > 1 ? 's' : ''}` : 'pas de note'}`}
                    aria-pressed={actif}
                    onClick={() => setChoix(actif ? null : { sujet: l.sujet, c })}
                    className="flex h-9 items-center justify-center rounded text-xs font-semibold"
                    style={{
                      background: n.fond,
                      color: n.encre,
                      outline: actif ? '2px solid var(--vt-text)' : c.score === null ? '1px dashed var(--vt-line)' : 'none',
                      outlineOffset: c.score === null && !actif ? '-1px' : '1px',
                    }}
                  >
                    {n.signe}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
      {choix && !tableau ? (
        <p role="status" className="m-0 text-sm text-soft">
          <strong className="text-text">{SUJET_LABELS[choix.sujet]}</strong>, {nomMois(choix.c.mois, true)} :{' '}
          {choix.c.mentions ? `${niveau(choix.c.score).mot} (${choix.c.mentions} mention${choix.c.mentions > 1 ? 's' : ''})` : 'pas de note ce mois-là'}
        </p>
      ) : null}
    </figure>
  );
}
