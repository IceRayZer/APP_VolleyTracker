import { useId, useMemo, useState } from 'react';
import type { PointMental } from '../../lib/synthese/calcul';
import { cx } from '../ui';

/**
 * Confiance et humeur au fil des séances (1 à 5) : deux courbes sur un seul axe, nommées au bout
 * de la ligne et dans la légende, survol avec repère vertical, et vue en tableau.
 */

const SERIES = [
  { cle: 'confiance', nom: 'Confiance', couleur: 'var(--vt-serie-1)' },
  { cle: 'humeur', nom: 'Humeur', couleur: 'var(--vt-serie-2)' },
] as const;

const L = 320;
const H = 150;
const M = { haut: 10, bas: 22, gauche: 22, droite: 74 };

function jourCourt(day: string): string {
  const [, m, d] = day.split('-');
  return `${Number(d)}/${Number(m)}`;
}

export function CourbeMental({ serie }: { serie: PointMental[] }) {
  const [survol, setSurvol] = useState<number | null>(null);
  const [tableau, setTableau] = useState(false);
  const titreId = useId();
  const n = serie.length;
  const x = (i: number) => M.gauche + (n <= 1 ? (L - M.gauche - M.droite) / 2 : (i * (L - M.gauche - M.droite)) / (n - 1));
  const y = (v: number) => M.haut + ((5 - v) * (H - M.haut - M.bas)) / 4;

  const chemins = useMemo(
    () =>
      SERIES.map((s) => {
        const pts = serie.map((p, i) => [i, p[s.cle]] as const).filter((p): p is readonly [number, number] => p[1] !== undefined);
        return { ...s, pts, d: pts.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ') };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [serie],
  );

  if (n === 0) return null;
  const point = survol !== null ? serie[survol] : null;

  return (
    <figure className="m-0 flex flex-col gap-2" aria-labelledby={titreId}>
      <figcaption id={titreId} className="flex items-center justify-between gap-3">
        <span className="flex gap-4 text-sm text-soft">
          {SERIES.map((s) => (
            <span key={s.cle} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-0.5 w-4 rounded-full" style={{ background: s.couleur }} />
              {s.nom}
            </span>
          ))}
        </span>
        <button type="button" className="min-h-11 text-sm font-semibold text-accent-ink" aria-pressed={tableau} onClick={() => setTableau((t) => !t)}>
          {tableau ? 'Voir la courbe' : 'Voir en tableau'}
        </button>
      </figcaption>
      {tableau ? (
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1.5 font-medium">Jour</th>
              <th className="py-1.5 text-right font-medium">Confiance</th>
              <th className="py-1.5 text-right font-medium">Humeur</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {serie.map((p) => (
              <tr key={p.day} className="border-t border-line">
                <td className="py-1.5">{jourCourt(p.day)}</td>
                <td className="py-1.5 text-right">{p.confiance ?? '–'}</td>
                <td className="py-1.5 text-right">{p.humeur ?? '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${L} ${H}`} className="block h-auto w-full" role="img" aria-label={`Confiance et humeur sur ${n} jours notés, de 1 à 5`}>
            {[1, 3, 5].map((v) => (
              <g key={v}>
                <line x1={M.gauche} x2={L - M.droite} y1={y(v)} y2={y(v)} stroke="var(--vt-line)" strokeWidth={v === 1 ? 1 : 0.5} />
                <text x={M.gauche - 6} y={y(v) + 3.5} textAnchor="end" fontSize="10" fill="var(--vt-muted)" className="tabular-nums">
                  {v}
                </text>
              </g>
            ))}
            <text x={M.gauche} y={H - 6} fontSize="10" fill="var(--vt-muted)">
              {jourCourt(serie[0]!.day)}
            </text>
            {n > 1 ? (
              <text x={L - M.droite} y={H - 6} fontSize="10" fill="var(--vt-muted)" textAnchor="end">
                {jourCourt(serie[n - 1]!.day)}
              </text>
            ) : null}
            {survol !== null ? <line x1={x(survol)} x2={x(survol)} y1={M.haut} y2={H - M.bas} stroke="var(--vt-muted)" strokeWidth={1} strokeDasharray="2 3" /> : null}
            {chemins.map((c) => (
              <g key={c.cle}>
                <path d={c.d} fill="none" stroke={c.couleur} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                {c.pts.map(([i, v]) => (
                  <circle key={i} cx={x(i)} cy={y(v)} r={survol === i ? 4.5 : 3} fill={c.couleur} stroke="var(--vt-surface)" strokeWidth={2} />
                ))}
                {c.pts.length ? (
                  <text x={x(c.pts.at(-1)![0]) + 8} y={y(c.pts.at(-1)![1]) + (c.cle === 'confiance' ? -3 : 11)} fontSize="11" fill="var(--vt-text)">
                    {c.nom}
                  </text>
                ) : null}
              </g>
            ))}
            {/* Zones de survol, plus larges que les points. */}
            {serie.map((p, i) => (
              <rect
                key={p.day}
                x={x(i) - (L - M.gauche - M.droite) / Math.max(1, n - 1) / 2}
                y={0}
                width={(L - M.gauche - M.droite) / Math.max(1, n - 1)}
                height={H}
                fill="transparent"
                onPointerEnter={() => setSurvol(i)}
                onPointerDown={() => setSurvol(i)}
                onPointerLeave={() => setSurvol(null)}
              />
            ))}
          </svg>
          {point ? (
            <div
              role="status"
              className={cx('pointer-events-none absolute top-0 rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-xs leading-snug shadow-lg')}
              style={{ left: `${Math.min(70, Math.max(0, (x(survol!) / L) * 100 - 15))}%` }}
            >
              <div className="font-semibold">{jourCourt(point.day)}</div>
              <div>Confiance : {point.confiance ?? '–'}</div>
              <div>Humeur : {point.humeur ?? '–'}</div>
            </div>
          ) : null}
        </div>
      )}
    </figure>
  );
}
