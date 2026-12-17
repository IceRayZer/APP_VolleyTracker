import { useState } from 'react';
import { FORMES, REGION_LABELS, regionsDesMuscles, type Forme, type Region, type Vue } from '../../lib/visuels/silhouette';

/**
 * Silhouette du corps, face et dos : les muscles travaillés par la fiche sont éclairés.
 * Toucher une zone affiche son nom.
 */

function Corps({ x }: { x: number }) {
  // Mannequin simple, en gris : tête, tronc, bras, bassin, jambes.
  return (
    <g transform={`translate(${x} 0)`} fill="var(--vt-surface-2)" stroke="var(--vt-line)" strokeWidth={1.2}>
      <circle cx={100} cy={38} r={21} />
      <rect x={92} y={56} width={16} height={16} rx={5} />
      <path d="M62 78 Q100 68 138 78 L135 150 Q133 188 129 206 L71 206 Q67 188 65 150 Z" />
      <rect x={36} y={80} width={25} height={134} rx={12} />
      <rect x={139} y={80} width={25} height={134} rx={12} />
      <circle cx={47} cy={224} r={9} />
      <circle cx={153} cy={224} r={9} />
      <path d="M71 200 L129 200 L132 232 L100 240 L68 232 Z" />
      <rect x={67} y={222} width={31} height={182} rx={14} />
      <rect x={102} y={222} width={31} height={182} rx={14} />
      <ellipse cx={81} cy={408} rx={15} ry={6} />
      <ellipse cx={119} cy={408} rx={15} ry={6} />
    </g>
  );
}

function FormeSvg({ forme, x, actif, choisi, onChoix }: { forme: Forme; x: number; actif: boolean; choisi: boolean; onChoix: (r: Region) => void }) {
  const props = {
    fill: actif ? 'var(--vt-accent)' : 'transparent',
    fillOpacity: actif ? (choisi ? 1 : 0.85) : 0,
    stroke: choisi ? 'var(--vt-text)' : actif ? 'var(--vt-accent-ink)' : 'none',
    strokeWidth: choisi ? 2 : 1,
    onClick: () => onChoix(forme.region),
    style: { cursor: 'pointer' } as const,
  };
  const copies = forme.symetrique ? [1, -1] : [1];
  return (
    <g transform={`translate(${x} 0)`}>
      {copies.map((sens) => (
        <g key={sens} transform={sens === -1 ? 'translate(200 0) scale(-1 1)' : undefined}>
          {forme.ellipse ? (
            <ellipse cx={forme.ellipse[0]} cy={forme.ellipse[1]} rx={forme.ellipse[2]} ry={forme.ellipse[3]} {...props}>
              <title>{REGION_LABELS[forme.region]}</title>
            </ellipse>
          ) : (
            <path d={forme.chemin} {...props}>
              <title>{REGION_LABELS[forme.region]}</title>
            </path>
          )}
        </g>
      ))}
    </g>
  );
}

export function Silhouette({ muscles }: { muscles: string[] }) {
  const { regions, inconnus } = regionsDesMuscles(muscles);
  const [choisie, setChoisie] = useState<Region | null>(null);
  const actives = new Set(regions);
  const vues: Array<{ vue: Vue; x: number; titre: string }> = [
    { vue: 'face', x: 0, titre: 'Face' },
    { vue: 'dos', x: 220, titre: 'Dos' },
  ];
  return (
    <div className="flex flex-col gap-2" data-testid="silhouette">
      <svg viewBox="0 -18 420 440" className="mx-auto w-full max-w-sm" role="img" aria-label={`Muscles travaillés : ${regions.map((r) => REGION_LABELS[r]).join(', ') || 'aucun repéré'}`}>
        {vues.map((v) => (
          <g key={v.vue}>
            <text x={v.x + 100} y={-4} textAnchor="middle" fontSize={13} fill="var(--vt-muted)">
              {v.titre}
            </text>
            <Corps x={v.x} />
            {FORMES.filter((f) => f.vue === v.vue).map((f, i) => (
              <FormeSvg key={`${f.region}-${i}`} forme={f} x={v.x} actif={actives.has(f.region)} choisi={choisie === f.region} onChoix={setChoisie} />
            ))}
          </g>
        ))}
      </svg>
      <p className="m-0 min-h-5 text-center text-sm text-soft" aria-live="polite">
        {choisie ? REGION_LABELS[choisie] : regions.length ? 'Touche une zone pour voir son nom.' : ''}
      </p>
      {regions.length ? (
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {regions.map((r) => (
            <li key={r}>
              <button
                type="button"
                onClick={() => setChoisie(r)}
                aria-pressed={choisie === r}
                className="min-h-9 rounded-full bg-accent-soft px-3 text-[13px] font-semibold text-accent-text"
              >
                {REGION_LABELS[r]}
              </button>
            </li>
          ))}
          {inconnus.map((m) => (
            <li key={m} className="flex min-h-9 items-center rounded-full border border-line px-3 text-[13px] text-muted">
              {m}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
