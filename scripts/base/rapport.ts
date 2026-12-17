import type { Revue } from '../../src/lib/base/pack';
import type { Fiche } from '../../src/lib/data/schemas';
import { CONSIGNES_VERSION, DOMAINE_LABELS } from './consignes';
import type { ResultatLot, Statut } from './lot';

/** Rapport lisible d'un lot : ce qui a été fait, ce qui a été refusé, ce qu'il faut relire en priorité. */

const STATUTS: Record<Statut, string> = {
  generee: 'générée',
  inchangee: 'inchangée',
  reprise: 'reprise d’un autre lot',
  refusee: 'refusée',
  reportee: 'reportée',
  'sans-materiau': 'sans source disponible',
  'a-blanc': 'à blanc',
};

function cellule(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

export function compter(resultat: ResultatLot): Record<Statut, number> {
  const out: Record<Statut, number> = { generee: 0, inchangee: 0, reprise: 0, refusee: 0, reportee: 0, 'sans-materiau': 0, 'a-blanc': 0 };
  for (const e of resultat.elements) out[e.statut] += 1;
  return out;
}

export function resume(resultat: ResultatLot): string {
  const n = compter(resultat);
  const parts = (Object.keys(n) as Statut[]).filter((s) => n[s] > 0).map((s) => `${n[s]} ${STATUTS[s]}${n[s] > 1 && s !== 'a-blanc' && s !== 'sans-materiau' && s !== 'reprise' ? 's' : ''}`);
  return `${resultat.pack.fiches.length} fiches dans le pack (${parts.join(', ')}).${resultat.arret ? ` Arrêt avant la fin : ${resultat.arret}` : ''}`;
}

export function rapportMarkdown(resultat: ResultatLot, liensCasses: string[] = []): string {
  const fiches = new Map((resultat.pack.fiches as Fiche[]).map((f) => [f.id, f]));
  const revue = resultat.pack.revue as Record<string, Revue>;
  const lignes: string[] = [
    `# Rapport du lot « ${resultat.pack.lot} »`,
    '',
    `- Généré le : ${resultat.pack.genereLe}`,
    `- Modèle : ${resultat.modele}`,
    `- Consignes : version ${CONSIGNES_VERSION} (scripts/base/consignes.ts)`,
    `- ${resume(resultat)}`,
    '',
  ];

  if (resultat.erreursPack.length > 0) {
    lignes.push('## Erreurs sur l’ensemble du pack', '', ...resultat.erreursPack.map((e) => `- ${e}`), '');
  }

  lignes.push('## Fiches', '', '| Domaine | Fiche | Statut | Sources | À vérifier |', '| --- | --- | --- | --- | --- |');
  for (const e of resultat.elements) {
    const fiche = fiches.get(e.id);
    const r = revue[e.id];
    const aVerifier = r ? r.avertissements.length + r.doutes.length + r.ajouts.length : 0;
    lignes.push(
      `| ${DOMAINE_LABELS[e.domaine]} | ${cellule(fiche?.titre ?? e.titre ?? e.cle)} | ${STATUTS[e.statut]} | ${cellule(
        fiche ? fiche.sources.map((s) => s.id).join(', ') : '',
      )} | ${aVerifier || ''} |`,
    );
  }
  lignes.push('');

  const refusees = resultat.elements.filter((e) => e.statut === 'refusee' || e.statut === 'sans-materiau');
  if (refusees.length > 0) {
    lignes.push('## Refusées ou impossibles', '');
    for (const e of refusees) {
      lignes.push(`### ${e.cle}`, '', ...e.erreurs.map((x) => `- ${x}`), ...e.indisponibles.map((x) => `- Source : ${x}`), '');
    }
  }

  const indispo = resultat.elements.filter((e) => e.indisponibles.length > 0 && e.statut !== 'sans-materiau');
  if (indispo.length > 0) {
    lignes.push('## Sources indisponibles (fiche faite avec les autres)', '');
    for (const e of indispo) lignes.push(`- ${e.cle} : ${e.indisponibles.join(' ; ')}`);
    lignes.push('');
  }

  if (liensCasses.length > 0) {
    lignes.push('## Liens sources qui ne répondent pas', '', ...liensCasses.map((l) => `- ${l}`), '');
  }

  const fusions = resultat.elements.filter((e) => e.fusion.length > 0);
  if (fusions.length > 0) {
    lignes.push('## Dédoublonnage', '');
    for (const e of fusions) lignes.push(`- ${fiches.get(e.id)?.titre ?? e.cle} : fusionnée avec ${e.fusion.join(', ')}`);
    lignes.push('');
  }

  const aRelire = resultat.elements.filter((e) => {
    const r = revue[e.id];
    return r && (r.avertissements.length > 0 || r.doutes.length > 0 || r.ajouts.length > 0);
  });
  if (aRelire.length > 0) {
    lignes.push('## À relire en priorité', '');
    for (const e of aRelire) {
      const r = revue[e.id] as Revue;
      lignes.push(`### ${fiches.get(e.id)?.titre ?? e.cle}`, '');
      for (const a of r.avertissements) lignes.push(`- Contrôle : ${a}`);
      for (const d of r.doutes) lignes.push(`- Doute sur la source : ${d}`);
      for (const a of r.ajouts) lignes.push(`- Ajout hors source : ${a}`);
      lignes.push('');
    }
  }
  return `${lignes.join('\n').trimEnd()}\n`;
}

/**
 * Rapport du mode à blanc : quelles sources ont été trouvées pour chaque fiche, sans aucun extrait
 * (les documents protégés ne doivent pas apparaître dans les journaux publics).
 */
export function rapportABlanc(resultat: ResultatLot): string {
  const lignes = [
    `# Sources du lot « ${resultat.pack.lot} » (à blanc, sans IA)`,
    '',
    '| Élément | Sources trouvées | Problèmes |',
    '| --- | --- | --- |',
  ];
  for (const e of resultat.elements) {
    const trouvees = (e.trouvees ?? []).map((t) => `${t.source} (${t.caracteres} car.)`).join(', ');
    lignes.push(`| ${cellule(e.cle)} | ${cellule(trouvees || '—')} | ${cellule(e.indisponibles.join(' ; '))} |`);
  }
  const vides = resultat.elements.filter((e) => e.statut === 'sans-materiau').length;
  lignes.push('', `${resultat.elements.length - vides} éléments sur ${resultat.elements.length} ont au moins une source.`);
  return `${lignes.join('\n')}\n`;
}
