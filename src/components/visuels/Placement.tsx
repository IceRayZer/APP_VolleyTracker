import { useId } from 'react';
import { ombreContre, POSTE_LABELS, quiVaOu, type Pion, type Placement, type Poste, type Variante } from '../../lib/visuels/placements';

/**
 * Schéma d'un placement : notre demi-terrain (filet en haut) et, pour la défense, le camp adverse
 * au-dessus. Zones colorées : la zone de chaque réceptionneur. Couloirs clairs : là où l'attaque
 * adverse peut passer. Zone sombre : l'ombre du contre, juste derrière lui, où la frappe ne retombe pas.
 */

const COULEURS_ZONES = ['var(--vt-serie-1)', 'var(--vt-serie-2)', 'var(--vt-ok)', 'var(--vt-tag-question)', 'var(--vt-info)'];

function couleur(j: Pion): { fond: string; texte: string; trait: string } {
  if (j.poste === 'passeur') return { fond: 'var(--vt-accent)', texte: 'var(--vt-on-accent)', trait: 'var(--vt-accent)' };
  if (j.poste === 'libero') return { fond: 'var(--vt-info)', texte: 'var(--vt-bg)', trait: 'var(--vt-info)' };
  return { fond: 'var(--vt-surface-2)', texte: 'var(--vt-text)', trait: 'var(--vt-soft)' };
}

const pts = (points: ReadonlyArray<readonly [number, number]>) => points.map(([x, y]) => `${x},${y}`).join(' ');

function Jeton({ x, y, etiquette, fond, texte, trait, discret }: { x: number; y: number; etiquette: string; fond: string; texte: string; trait: string; discret?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`} opacity={discret ? 0.5 : 1}>
      <circle r={0.5} fill={fond} stroke={trait} strokeWidth={0.06} />
      <text textAnchor="middle" dominantBaseline="central" fontSize={etiquette.length > 2 ? 0.3 : etiquette.length > 1 ? 0.36 : 0.46} fontWeight={700} fill={texte}>
        {etiquette}
      </text>
    </g>
  );
}

export function PlacementSchema({ placement, variante, mini = false }: { placement: Placement; variante: Variante; mini?: boolean }) {
  const uid = useId().replace(/:/g, '');
  const complet = placement.vue === 'complet';
  const haut = complet ? -5.4 : -3.6;
  const a = variante.adversaire;
  const ombre = variante.contre ? ombreContre([a.x, a.y], variante.contre) : null;
  const description = `Schéma ${placement.titre}${placement.variantes.length > 1 ? `, ${variante.label}` : ''}. ${a.nom} : ${
    a.x < 3 ? 'à gauche' : a.x <= 6 ? 'au centre' : 'à droite'
  }. ${quiVaOu(variante).join('. ')}.`;
  return (
    <svg
      viewBox={`-0.8 ${haut} 10.6 ${9.9 - haut}`}
      className="w-full"
      data-testid={mini ? undefined : 'placement-schema'}
      {...(mini ? { 'aria-hidden': true } : { role: 'img', 'aria-label': description })}
    >
      <defs>
        {/* Les couloirs et l'ombre restent dans la largeur du terrain. */}
        <clipPath id={`${uid}-largeur`}>
          <rect x={0} y={-9} width={9} height={18} />
        </clipPath>
        <clipPath id={`${uid}-nous`}>
          <rect x={0} y={0} width={9} height={9} />
        </clipPath>
        {/* Les couloirs passent par-dessus le contre : ils ne retombent pas dans son ombre. */}
        <mask id={`${uid}-hors-ombre`}>
          <rect x={-2} y={-10} width={14} height={22} fill="white" />
          {ombre ? <polygon points={pts(ombre)} fill="black" /> : null}
        </mask>
      </defs>

      {/* Camp adverse (en partie) et notre camp. */}
      {complet ? (
        <>
          <rect x={0} y={-9} width={9} height={9} fill="var(--vt-surface-2)" opacity={0.55} stroke="var(--vt-line)" strokeWidth={0.05} />
          <line x1={0} y1={-3} x2={9} y2={-3} stroke="var(--vt-line)" strokeWidth={0.05} />
        </>
      ) : null}
      <rect x={0} y={0} width={9} height={9} fill="var(--vt-surface)" stroke="var(--vt-soft)" strokeWidth={0.06} />
      <line x1={0} y1={3} x2={9} y2={3} stroke="var(--vt-soft)" strokeWidth={0.05} />

      {/* Zones de réception. */}
      {(variante.zones ?? []).map((z, i) => {
        const c = COULEURS_ZONES[i % COULEURS_ZONES.length];
        return <polygon key={z.pion} points={pts(z.points)} fill={c} fillOpacity={0.24} stroke={c} strokeOpacity={0.7} strokeWidth={0.04} />;
      })}

      {/* Couloirs d'attaque et ombre du contre. */}
      <g clipPath={`url(#${uid}-largeur)`}>
        <g mask={`url(#${uid}-hors-ombre)`}>
          {(variante.couloirs ?? []).map(([p1, p2], i) => (
            <polygon key={i} points={pts([[a.x, a.y], p1, p2])} fill="var(--vt-accent)" fillOpacity={0.24} />
          ))}
        </g>
      </g>
      {ombre ? (
        <g clipPath={`url(#${uid}-nous)`}>
          <polygon points={pts(ombre)} fill="var(--vt-text)" fillOpacity={0.16} />
        </g>
      ) : null}

      {/* Filet, et les mains du contre. */}
      <line x1={-0.5} y1={0} x2={9.5} y2={0} stroke="var(--vt-text)" strokeWidth={0.14} />
      {variante.contre ? (
        <line x1={variante.contre[0]} y1={0.16} x2={variante.contre[1]} y2={0.16} stroke="var(--vt-ok)" strokeWidth={0.2} strokeLinecap="round" />
      ) : null}
      {!mini ? (
        <text x={9.75} y={-0.2} textAnchor="end" fontSize={0.34} fill="var(--vt-muted)">
          Filet
        </text>
      ) : null}

      {/* Adversaire, puis nos joueurs. */}
      <Jeton x={a.x} y={a.y} etiquette={a.etiquette} fond="var(--vt-danger)" texte="var(--vt-bg)" trait="var(--vt-danger)" />
      {variante.pions.map((j) => (
        <g key={j.id} data-testid={mini ? undefined : 'placement-joueur'}>
          <Jeton x={j.x} y={j.y} etiquette={j.etiquette} {...couleur(j)} {...(j.discret ? { discret: true } : {})} />
        </g>
      ))}
    </svg>
  );
}

/** Qui est qui, et ce que veulent dire les couleurs du schéma. */
export function LegendePlacement({ variante }: { variante: Variante }) {
  const vus = new Map<string, Poste>();
  for (const j of variante.pions) if (!vus.has(j.etiquette)) vus.set(j.etiquette, j.poste);
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-[13px] text-muted">
      <li>
        <span className="font-semibold text-soft">{variante.adversaire.etiquette}</span> {variante.adversaire.nom.toLowerCase()}
      </li>
      {[...vus].map(([etiquette, poste]) => (
        <li key={etiquette}>
          <span className="font-semibold text-soft">{etiquette}</span> {POSTE_LABELS[poste].toLowerCase()}
        </li>
      ))}
      {variante.zones?.length ? <li>Zones colorées : la zone de chaque joueur</li> : null}
      {variante.couloirs?.length ? <li>Couloirs clairs : où l’attaque peut passer</li> : null}
      {variante.contre ? <li>Zone sombre : l’ombre du contre, où la frappe ne retombe pas</li> : null}
      {variante.pions.some((j) => j.discret) ? <li>Joueur pâle : moins sollicité ici</li> : null}
    </ul>
  );
}
