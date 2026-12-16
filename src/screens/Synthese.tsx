import { ComingSoon, PreviewList } from '../components/ComingSoon';
import { Screen } from '../components/Shell';

export default function Synthese() {
  return (
    <Screen title="Synthèse" route="synthese">
      <ComingSoon
        step={10}
        title="Ta progression, tirée de ton journal"
        preview={
          <PreviewList
            items={[
              'Ta priorité n°1 du moment, avec les notes qui la prouvent.',
              'Points à travailler avec leur tendance, et tes forces.',
              'Ce qu’on te dit souvent (coach, coéquipiers) et tes questions ouvertes.',
              'Récap de la semaine, du mois et de la saison.',
            ]}
          />
        }
      >
        <p className="m-0">Elle a besoin de quelques semaines de journal pour être juste : elle arrive après le Journal.</p>
      </ComingSoon>
    </Screen>
  );
}
