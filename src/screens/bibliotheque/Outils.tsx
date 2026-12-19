import { useState } from 'react';
import { href } from '../../app/router';
import { ChevronIcon, CourtIcon, FigureIcon, FriendsIcon } from '../../components/icons';
import { Screen } from '../../components/Shell';
import { Card } from '../../components/ui';
import { PostureAnimee } from '../../components/visuels/Posture';
import { Terrain } from '../../components/visuels/Terrain';
import { POSTURE_IDS, POSTURES, type PostureId } from '../../lib/visuels/postures';
import { SYSTEME_RESUMES, SYSTEMES } from '../../lib/visuels/terrain';
import { ToggleChip } from '../journal/parts';

/** Les schémas en accès direct : le terrain et ses rotations, et les gestes de base en images. */

const retour = { onBack: () => window.location.assign(href('bibliotheque')) };

export function TerrainEcran() {
  return (
    <Screen title="Terrain et rotations" route="bibliotheque" back {...retour} showAI={false}>
      <Terrain anime />
      <Card>
        <h2 className="m-0 text-[17px] font-semibold">Les trois façons de jouer</h2>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {SYSTEMES.map((s) => (
            <li key={s} className="text-[15px] leading-relaxed text-soft">
              <span className="font-semibold text-text">{s === 'loisir' ? 'Loisir' : s} : </span>
              {SYSTEME_RESUMES[s]}
            </li>
          ))}
        </ul>
      </Card>
    </Screen>
  );
}

export function GestesEcran() {
  const [id, setId] = useState<PostureId>('attente');
  return (
    <Screen title="Gestes en images" route="bibliotheque" back {...retour} showAI={false}>
      <div className="vt-noscroll -mx-5 flex gap-2 overflow-x-auto px-5" role="group" aria-label="Choisir un geste">
        {POSTURE_IDS.map((p) => (
          <ToggleChip key={p} pressed={id === p} onClick={() => setId(p)}>
            {POSTURES[p].titre}
          </ToggleChip>
        ))}
      </div>
      <PostureAnimee key={id} id={id} />
    </Screen>
  );
}

/** Les entrées vers les schémas, en haut de la Bibliothèque. */
export function LiensOutils() {
  const liens = [
    { href: href('bibliotheque', 'terrain'), titre: 'Terrain et rotations', texte: 'Qui va où, avant et après le service', Icone: CourtIcon },
    { href: href('bibliotheque', 'gestes'), titre: 'Gestes en images', texte: 'Manchette, passe, service, attaque…', Icone: FigureIcon },
    {
      href: href('bibliotheque', 'placements'),
      titre: 'Placements',
      texte: 'Réception, défense, couverture : de 6 contre 6 à 2 contre 2',
      Icone: FriendsIcon,
      large: true,
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-2">
      {liens.map(({ href: lien, titre, texte, Icone, large }) => (
        <a
          key={titre}
          href={lien}
          className={`flex flex-col gap-1.5 rounded-2xl border border-line bg-surface p-3 text-text no-underline hover:bg-surface-2/60${large ? ' col-span-2' : ''}`}
        >
          <span className="flex items-center justify-between text-accent-text">
            <Icone size={22} />
            <ChevronIcon size={18} className="text-faint" />
          </span>
          <span className="text-[15px] leading-snug font-semibold">{titre}</span>
          <span className="text-[13px] leading-snug text-muted">{texte}</span>
        </a>
      ))}
    </div>
  );
}
