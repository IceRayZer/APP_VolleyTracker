import { ComingSoon } from '../components/ComingSoon';
import { Screen } from '../components/Shell';
import { Eyebrow } from '../components/ui';

const EXAMPLES = [
  'Je rate mes manchettes quand le service est flottant, qu’est-ce que je peux travailler seul ?',
  'Donne-moi 20 minutes de renfo pour sauter plus haut, j’ai juste un élastique.',
  'Explique-moi la rotation en 5-1 quand on est au service.',
];

export default function Coach() {
  return (
    <Screen title="Coach" route="coach">
      <p className="m-0 text-[17px] leading-relaxed">
        Pose ta question à voix haute ou par écrit. Je te réponds avec des exercices précis, adaptés à ton niveau.
      </p>
      <ComingSoon step={8} title="Le Coach arrive après la base de connaissances">
        <p className="m-0">
          Il ne répondra jamais « de mémoire » : il cherchera d’abord dans les fiches de l’app, puis te proposera des
          cartes exercice cliquables, avec leur source.
        </p>
        <p className="m-0">
          Déjà prêt dans ce socle : l’installation, le hors-ligne, ta clé IA (à tester dans les réglages) et la porte
          d’entrée unique vers l’IA qu’utilisera le Coach.
        </p>
      </ComingSoon>
      <div className="flex flex-col gap-2">
        <Eyebrow>Tu pourras demander par exemple</Eyebrow>
        {EXAMPLES.map((q) => (
          <div key={q} className="rounded-2xl border border-line bg-surface px-4 py-3.5 text-[15px] leading-snug">
            « {q} »
          </div>
        ))}
      </div>
    </Screen>
  );
}
