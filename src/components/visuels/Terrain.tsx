import { useEffect, useMemo, useState } from 'react';
import {
  CONTEXTE_LABELS,
  explication,
  nomRotation,
  PHASE_LABELS,
  positions,
  ROLE_LABELS,
  SYSTEME_LABELS,
  SYSTEMES,
  type Contexte,
  type Joueur,
  type Phase,
  type Role,
  type Systeme,
  type Zone,
} from '../../lib/visuels/terrain';
import { BackIcon, ChevronIcon, PauseIcon, PlayIcon } from '../icons';
import { cx, Segmented } from '../ui';

/**
 * Terrain interactif : les 6 joueurs d'une équipe, rotation par rotation, au moment du service
 * et une fois le ballon en jeu. Les joueurs glissent d'une position à l'autre ; la lecture
 * enchaîne les deux moments en boucle (sauf si l'appareil demande moins d'animations).
 */

const ZONES_FOND: Array<{ zone: Zone; x: number; y: number }> = [
  { zone: 4, x: 1.5, y: 1.5 },
  { zone: 3, x: 4.5, y: 1.5 },
  { zone: 2, x: 7.5, y: 1.5 },
  { zone: 5, x: 1.5, y: 6 },
  { zone: 6, x: 4.5, y: 6 },
  { zone: 1, x: 7.5, y: 6 },
];

/** Paires de la règle de position, dessinées à la demande. */
const REGLE: Array<[Zone, Zone]> = [
  [4, 5],
  [3, 6],
  [2, 1],
  [4, 3],
  [3, 2],
  [5, 6],
  [6, 1],
];

function couleur(j: Joueur): { fond: string; texte: string; trait: string } {
  if (j.passe) return { fond: 'var(--vt-accent)', texte: 'var(--vt-on-accent)', trait: 'var(--vt-accent)' };
  if (j.role === 'libero') return { fond: 'var(--vt-info)', texte: 'var(--vt-bg)', trait: 'var(--vt-info)' };
  return { fond: 'var(--vt-surface-2)', texte: 'var(--vt-text)', trait: 'var(--vt-soft)' };
}

function prefereMoinsDAnimations(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

export interface TerrainProps {
  systeme?: Systeme;
  contexte?: Contexte;
  phase?: Phase;
  rotation?: number;
  /** Lecture automatique au départ (avant ↔ après le service). */
  anime?: boolean;
  /** Montrer le choix du système (masqué dans une fiche qui parle d'un système précis). */
  choixSysteme?: boolean;
  /** Montrer la règle de position au départ. */
  regle?: boolean;
}

export function TerrainSchema({ joueurs, precedents, regle }: { joueurs: Joueur[]; precedents?: Joueur[]; regle: boolean }) {
  const parZone = new Map(joueurs.map((j) => [j.zone, j]));
  const avant = new Map((precedents ?? []).map((j) => [j.id, j]));
  return (
    <svg viewBox="-0.7 -1.3 10.4 12.3" className="w-full" role="img" aria-label={`Terrain : ${joueurs.map((j) => `${j.etiquette || 'joueur'} en zone ${j.zone}`).join(', ')}`}>
      {/* Sol, lignes et filet. */}
      <rect x={0} y={0} width={9} height={9} rx={0.08} fill="var(--vt-surface)" stroke="var(--vt-soft)" strokeWidth={0.06} />
      <line x1={0} y1={3} x2={9} y2={3} stroke="var(--vt-soft)" strokeWidth={0.05} />
      {[3, 6].map((x) => (
        <line key={x} x1={x} y1={0} x2={x} y2={9} stroke="var(--vt-line)" strokeWidth={0.03} strokeDasharray="0.15 0.15" />
      ))}
      <line x1={-0.5} y1={0} x2={9.5} y2={0} stroke="var(--vt-text)" strokeWidth={0.14} />
      <text x={4.5} y={-0.45} textAnchor="middle" fontSize={0.42} fill="var(--vt-muted)">
        Filet
      </text>
      <text x={9.2} y={2.95} fontSize={0.3} fill="var(--vt-faint)" textAnchor="end" transform="rotate(-90 9.2 2.95)">
        3 m
      </text>
      {ZONES_FOND.map((z) => (
        <text key={z.zone} x={z.x} y={z.y} textAnchor="middle" dominantBaseline="central" fontSize={1.3} fontWeight={700} fill="var(--vt-line)">
          {z.zone}
        </text>
      ))}

      {/* Règle de position : chaque joueur face à ses voisins. */}
      {regle
        ? REGLE.map(([a, b]) => {
            const ja = parZone.get(a);
            const jb = parZone.get(b);
            if (!ja || !jb || ja.sert || jb.sert) return null;
            return <line key={`${a}-${b}`} x1={ja.x} y1={ja.y} x2={jb.x} y2={jb.y} stroke="var(--vt-ok)" strokeWidth={0.05} strokeDasharray="0.12 0.1" />;
          })
        : null}

      {/* Déplacements depuis l'image précédente. */}
      {joueurs.map((j) => {
        const p = avant.get(j.id);
        if (!p || (Math.abs(p.x - j.x) < 0.3 && Math.abs(p.y - j.y) < 0.3)) return null;
        return (
          <line key={`trace-${j.id}`} x1={p.x} y1={p.y} x2={j.x} y2={j.y} stroke="var(--vt-faint)" strokeWidth={0.05} strokeDasharray="0.1 0.12" />
        );
      })}

      {joueurs.map((j) => {
        const c = couleur(j);
        return (
          <g
            key={j.id}
            data-testid="joueur"
            data-zone={j.zone}
            className="transition-transform duration-700 ease-in-out motion-reduce:transition-none"
            style={{ transform: `translate(${j.x}px, ${j.y}px)` }}
          >
            <circle r={0.46} fill={c.fond} stroke={c.trait} strokeWidth={0.06} />
            <text textAnchor="middle" dominantBaseline="central" fontSize={j.etiquette.length > 1 ? 0.36 : 0.46} fontWeight={700} fill={c.texte}>
              {j.etiquette}
            </text>
            {j.sert ? (
              <text y={0.85} textAnchor="middle" fontSize={0.32} fill="var(--vt-accent-text)">
                sert
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

function Legende({ joueurs }: { joueurs: Joueur[] }) {
  const roles = [...new Set(joueurs.map((j) => j.role))].filter((r): r is Exclude<Role, 'joueur'> => r !== 'joueur');
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-[13px] text-muted">
      {roles.length === 0 ? (
        <li>
          <span className="mr-1.5 inline-block h-3 w-3 rounded-full bg-accent align-middle" /> fait la passe (le joueur en 3)
        </li>
      ) : (
        roles.map((r) => (
          <li key={r}>
            <span className="font-semibold text-soft">{joueurs.find((j) => j.role === r)?.etiquette}</span> {ROLE_LABELS[r]}
          </li>
        ))
      )}
    </ul>
  );
}

export function Terrain({ systeme: systemeInitial = 'loisir', contexte: contexteInitial = 'ils-servent', phase: phaseInitiale = 'avant', rotation: rotationInitiale = 0, anime = false, choixSysteme = true, regle: regleInitiale = false }: TerrainProps) {
  const [systeme, setSysteme] = useState<Systeme>(systemeInitial);
  const [contexte, setContexte] = useState<Contexte>(contexteInitial);
  const [phase, setPhase] = useState<Phase>(phaseInitiale);
  const [rotation, setRotation] = useState(rotationInitiale);
  const [lecture, setLecture] = useState(() => anime && !prefereMoinsDAnimations());
  const [regle, setRegle] = useState(regleInitiale);

  const joueurs = useMemo(() => positions(systeme, rotation, contexte, phase), [systeme, rotation, contexte, phase]);
  // La trace montre d'où vient chaque joueur quand le ballon est en jeu.
  const traces = useMemo(() => (phase === 'apres' ? positions(systeme, rotation, contexte, 'avant') : undefined), [systeme, rotation, contexte, phase]);

  useEffect(() => {
    if (!lecture) return;
    const id = window.setInterval(() => setPhase((p) => (p === 'avant' ? 'apres' : 'avant')), 2600);
    return () => window.clearInterval(id);
  }, [lecture]);

  const tourner = (sens: 1 | -1) => {
    setRotation((r) => (r + sens + 6) % 6);
    setPhase('avant');
  };

  return (
    <div className="flex flex-col gap-3" data-testid="terrain">
      {choixSysteme ? (
        <Segmented
          label="Système de jeu"
          value={systeme}
          options={SYSTEMES.map((s) => ({ value: s, label: s === 'loisir' ? 'Loisir' : s }))}
          onChange={(s) => {
            setSysteme(s);
            setPhase('avant');
          }}
        />
      ) : null}
      <Segmented
        label="Qui sert"
        value={contexte}
        options={(['ils-servent', 'on-sert'] as const).map((c) => ({ value: c, label: CONTEXTE_LABELS[c] }))}
        onChange={(c) => {
          setContexte(c);
          setPhase('avant');
        }}
      />
      <div className="relative overflow-hidden rounded-2xl border border-line bg-bg p-2">
        <TerrainSchema joueurs={joueurs} {...(traces ? { precedents: traces } : {})} regle={regle && phase === 'avant'} />
      </div>
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Rotation précédente" onClick={() => tourner(-1)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-text">
          <BackIcon size={20} />
        </button>
        <div className="min-w-0 flex-1 text-center">
          <p className="m-0 text-[15px] font-semibold" data-testid="rotation">
            {nomRotation(systeme, rotation)}
          </p>
          <p className="m-0 text-xs text-muted">{SYSTEME_LABELS[systeme]}</p>
        </div>
        <button type="button" aria-label="Rotation suivante" onClick={() => tourner(1)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-text">
          <ChevronIcon size={20} />
        </button>
      </div>
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <Segmented
            label="Moment"
            value={phase}
            options={(['avant', 'apres'] as const).map((p) => ({ value: p, label: PHASE_LABELS[contexte][p] }))}
            onChange={(p) => {
              setLecture(false);
              setPhase(p);
            }}
          />
        </div>
        <button
          type="button"
          aria-label={lecture ? 'Mettre en pause' : 'Lancer l’animation'}
          aria-pressed={lecture}
          onClick={() => setLecture((l) => !l)}
          className={cx('flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-xl', lecture ? 'bg-accent text-on-accent' : 'border border-line bg-surface text-text')}
        >
          {lecture ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
        </button>
      </div>
      <p className="m-0 text-[15px] leading-relaxed text-soft" aria-live="polite">
        {explication(systeme, contexte, phase)}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Legende joueurs={joueurs} />
        <label className="flex min-h-11 items-center gap-2 text-sm text-soft">
          <input type="checkbox" checked={regle} onChange={(e) => setRegle(e.target.checked)} className="h-5 w-5 accent-[var(--vt-accent)]" />
          Règle de position
        </label>
      </div>
    </div>
  );
}
