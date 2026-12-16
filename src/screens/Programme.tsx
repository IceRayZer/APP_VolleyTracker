import { ComingSoon, PreviewList } from '../components/ComingSoon';
import { Screen } from '../components/Shell';

export default function Programme() {
  return (
    <Screen title="Programme" route="programme">
      <ComingSoon
        step={11}
        title="Tes chantiers et ta séance du jour"
        preview={
          <PreviewList
            items={[
              'Séance du jour avec la raison de chaque exercice.',
              'La semaine planifiée selon tes entraînements.',
              'Chantiers en cours avec leur progression, jusqu’à « résolu ».',
              'Mode séance : minuteur géant, écran allumé, annonce vocale (étape 9).',
            ]}
          />
        }
      >
        <p className="m-0">Il se construit à partir de la Synthèse et des fiches de la Bibliothèque.</p>
      </ComingSoon>
    </Screen>
  );
}
