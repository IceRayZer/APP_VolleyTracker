import { ComingSoon, PreviewList } from '../components/ComingSoon';
import { Screen } from '../components/Shell';

export default function Journal() {
  return (
    <Screen title="Journal" route="journal">
      <ComingSoon
        step={4}
        title="Ton carnet de bord, après le banc d’essai de la dictée"
        preview={
          <PreviewList
            items={[
              'Note rapide à la voix en sortant du terrain, même sans réseau.',
              'Bilan de séance guidé : ce qui a marché, ce qui coince, ce qu’on t’a dit.',
              'Étiquettes automatiques : positif, à travailler, conseil, question…',
              'Texte propre, mot à mot et audio d’origine gardés, pour réécouter et corriger.',
            ]}
          />
        }
      >
        <p className="m-0">
          On choisit d’abord le meilleur moteur de dictée sur ton vrai téléphone (étape 2), puis on fige le format des
          notes (étape 3) pour que rien ne se perde lors des mises à jour.
        </p>
      </ComingSoon>
    </Screen>
  );
}
