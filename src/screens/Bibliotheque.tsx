import { ComingSoon, PreviewList } from '../components/ComingSoon';
import { Screen } from '../components/Shell';

export default function Bibliotheque() {
  return (
    <Screen title="Bibliothèque" route="bibliotheque" back showAI={false}>
      <ComingSoon
        step={6}
        title="Toutes les fiches, consultables hors ligne"
        preview={
          <PreviewList
            items={[
              'Technique avec ballon, placement et tactique, renforcement, détente, prévention, mental et règles.',
              'Recherche par mots et par le sens : « j’ai mal au genou en atterrissant » trouve les bonnes fiches.',
              'Schémas de terrain animés et repères visuels clés pour chaque geste.',
            ]}
          />
        }
      >
        <p className="m-0">
          Un premier lot de 30 à 50 fiches te sera soumis pour validation (étape 5) avant de générer toute la base.
        </p>
      </ComingSoon>
    </Screen>
  );
}
