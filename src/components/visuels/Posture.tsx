import { useEffect, useRef, useState } from 'react';
import { interpoler, POSTURES, tete, type Point, type Pose, type PostureId } from '../../lib/visuels/postures';
import { BackIcon, ChevronIcon, PauseIcon, PlayIcon } from '../icons';
import { cx } from '../ui';

/**
 * Schéma animé d'un geste : un personnage de profil passe d'une image clé à l'autre.
 * Lecture en boucle, ou image par image (toujours image par image si l'appareil demande moins d'animations).
 */

const TRANSITION_MS = 700;
const PAUSE_MS = 1300;

function prefereMoinsDAnimations(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

function Membre({ points, couleur, epaisseur }: { points: Point[]; couleur: string; epaisseur: number }) {
  return (
    <polyline points={points.map((p) => p.join(',')).join(' ')} fill="none" stroke={couleur} strokeWidth={epaisseur} strokeLinecap="round" strokeLinejoin="round" />
  );
}

export function Personnage({ pose, filet }: { pose: Pose; filet?: boolean }) {
  const t = tete(pose);
  const loin = 'var(--vt-faint)';
  const pres = 'var(--vt-text)';
  return (
    <svg viewBox="0 -26 210 238" className="w-full" role="img" aria-hidden="true">
      <line x1={0} y1={206} x2={210} y2={206} stroke="var(--vt-line)" strokeWidth={2} />
      {filet ? (
        <g>
          <line x1={178} y1={206} x2={178} y2={18} stroke="var(--vt-soft)" strokeWidth={2} />
          <rect x={175} y={18} width={6} height={50} fill="none" stroke="var(--vt-soft)" strokeWidth={1.2} strokeDasharray="3 2" />
        </g>
      ) : null}
      {/* Côté le plus loin d'abord, plus pâle. */}
      <Membre points={[pose.bassin, pose.genouB, pose.piedB]} couleur={loin} epaisseur={9} />
      <Membre points={[pose.cou, pose.coudeB, pose.mainB]} couleur={loin} epaisseur={8} />
      <Membre points={[pose.bassin, pose.cou]} couleur={pres} epaisseur={12} />
      <Membre points={[pose.bassin, pose.genouA, pose.piedA]} couleur={pres} epaisseur={9} />
      <Membre points={[pose.cou, pose.coudeA, pose.mainA]} couleur={pres} epaisseur={8} />
      <circle cx={t[0]} cy={t[1]} r={12} fill={pres} />
      {pose.ballon ? <circle cx={pose.ballon[0]} cy={pose.ballon[1]} r={9} fill="var(--vt-accent)" stroke="var(--vt-accent-ink)" strokeWidth={1.2} /> : null}
    </svg>
  );
}

export function PostureAnimee({ id, anime = true }: { id: PostureId; anime?: boolean }) {
  const posture = POSTURES[id];
  const [index, setIndex] = useState(0);
  const [lecture, setLecture] = useState(() => anime && !prefereMoinsDAnimations() && posture.images.length > 1);
  const [pose, setPose] = useState<Pose>(posture.images[0]!.pose);
  const anim = useRef<number | undefined>(undefined);

  // Va vers l'image `cible` en douceur.
  const allerA = (cible: number, douceur = true) => {
    const depart = pose;
    const arrivee = posture.images[cible]!.pose;
    setIndex(cible);
    if (anim.current) cancelAnimationFrame(anim.current);
    if (!douceur || prefereMoinsDAnimations()) {
      setPose(arrivee);
      return;
    }
    const debut = performance.now();
    const pas = (now: number) => {
      const t = Math.min(1, (now - debut) / TRANSITION_MS);
      setPose(interpoler(depart, arrivee, t));
      if (t < 1) anim.current = requestAnimationFrame(pas);
    };
    anim.current = requestAnimationFrame(pas);
  };

  useEffect(() => {
    if (!lecture) return;
    const id = window.setTimeout(() => allerA((index + 1) % posture.images.length), PAUSE_MS + TRANSITION_MS);
    return () => window.clearTimeout(id);
    // allerA lit la pose courante : on relance seulement quand l'image change.
  }, [lecture, index]);

  useEffect(() => () => {
    if (anim.current) cancelAnimationFrame(anim.current);
  }, []);

  const n = posture.images.length;
  return (
    <div className="flex flex-col gap-2" data-testid="posture">
      <div className="rounded-2xl border border-line bg-bg p-2">
        <Personnage pose={pose} {...(posture.filet ? { filet: true } : {})} />
      </div>
      <p className="m-0 min-h-[3em] text-[15px] leading-snug text-soft" aria-live="polite" data-testid="legende-posture">
        <span className="font-semibold text-text">
          {index + 1}/{n}
        </span>{' '}
        {posture.images[index]!.legende}
      </p>
      {n > 1 ? (
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Image précédente" onClick={() => { setLecture(false); allerA((index - 1 + n) % n); }} className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-text">
            <BackIcon size={20} />
          </button>
          <button
            type="button"
            aria-label={lecture ? 'Mettre en pause' : 'Lancer l’animation'}
            aria-pressed={lecture}
            onClick={() => setLecture((l) => !l)}
            className={cx('flex h-11 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-semibold', lecture ? 'bg-accent text-on-accent' : 'border border-line bg-surface text-text')}
          >
            {lecture ? <PauseIcon size={18} /> : <PlayIcon size={18} />} {lecture ? 'Pause' : 'Lecture'}
          </button>
          <button type="button" aria-label="Image suivante" onClick={() => { setLecture(false); allerA((index + 1) % n); }} className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface text-text">
            <ChevronIcon size={20} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
