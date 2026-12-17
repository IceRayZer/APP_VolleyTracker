import { z } from 'zod';
import { exportBackup, importBackup, MIN_PASSPHRASE_LENGTH } from '../backup/backup';
import { BackupError } from '../backup/format';
import { rechargerApresImport } from '../backup/recharger';
import { fromBase64, toBase64 } from '../crypto/vault';
import { log } from '../log/techlog';
import { db } from '../store/db';
import { observable, useObservable } from '../store/observable';
import { deleteKey, getKey, saveKey, secretsStore } from '../store/secrets';
import { clientGist, fichiersAEnvoyer, GistError, lireContenu, type ClientGist } from './gist';

/**
 * Synchronisation entre tes appareils (option avancée) par un Gist secret de ton compte GitHub.
 * « Secret » veut dire non listé, pas privé : qui aurait son adresse pourrait l'ouvrir, d'où le
 * chiffrement de tout ce qui y est rangé.
 *
 * - Ce qui part : la même sauvegarde chiffrée que le fichier (PBKDF2 + AES-GCM avec ta phrase),
 *   sans les audios ni les photos (trop lourds : ils voyagent par le fichier de sauvegarde), sans
 *   les réglages propres à l'appareil (thème, taille du texte, essais de dictée) ni les tâches en
 *   attente. GitHub ne voit qu'un texte illisible.
 * - Quand : à l'ouverture de l'app, quand elle repasse au premier plan, au retour du réseau, quand
 *   tu la quittes, et sur « Synchroniser maintenant ».
 * - Comment : on lit d'abord la copie du Gist et on la fusionne (la version la plus récente de
 *   chaque élément gagne, rien n'est effacé), puis on envoie le résultat, seulement s'il diffère de
 *   la copie du Gist. Deux appareils à jour ne réécrivent donc rien.
 * - Jamais : si ta phrase n'ouvre pas la copie du Gist, rien n'est envoyé (rien n'est écrasé).
 * - Le jeton GitHub et la phrase restent sur l'appareil, avec tes clés IA (et sous ton verrou).
 */

export const SYNCHRO_KEY = 'synchro';
/** Pas deux synchronisations automatiques à moins de 30 secondes d'écart. */
export const ECART_MIN_MS = 30_000;

const etatSchema = z
  .object({
    gistId: z.string().optional(),
    derniere: z.object({ at: z.number(), recus: z.number(), envoye: z.boolean() }).optional(),
    erreur: z.object({ at: z.number(), code: z.string(), message: z.string() }).optional(),
  })
  .catch({});
export type EtatSynchro = z.infer<typeof etatSchema>;

export const synchroStore = observable<{ etat: EtatSynchro; enCours: boolean }>({ etat: {}, enCours: false });

export function useSynchro() {
  return useObservable(synchroStore);
}

export async function chargerEtatSynchro(): Promise<EtatSynchro> {
  const rec = await db.kv.get(SYNCHRO_KEY);
  const etat = etatSchema.parse(rec?.value ?? {});
  synchroStore.set({ ...synchroStore.get(), etat });
  return etat;
}

async function garderEtat(etat: EtatSynchro): Promise<void> {
  await db.kv.put({ key: SYNCHRO_KEY, value: etat, updatedAt: Date.now() });
  synchroStore.set({ ...synchroStore.get(), etat });
}

export type Configuration = 'absente' | 'verrouillee' | 'prete';

export function configuration(): Configuration {
  const k = secretsStore.get().keys;
  if (k.github.state === 'absent' || k.sync.state === 'absent') return 'absente';
  if (k.github.state === 'locked' || k.sync.state === 'locked') return 'verrouillee';
  return 'prete';
}

export type ResultatSynchro =
  | { statut: 'inactive' }
  | { statut: 'faite'; recus: number; envoye: boolean }
  | { statut: 'erreur'; code: string; message: string };

const MESSAGES_SAUVEGARDE: Partial<Record<string, string>> = {
  'wrong-passphrase': 'Cette phrase n’ouvre pas la copie rangée dans ton Gist : tape la même phrase que sur ton autre appareil. Rien n’a été envoyé.',
  'too-new': 'Ton autre appareil a une version plus récente de l’app : recharge celle-ci pour la mettre à jour. Rien n’a été envoyé.',
  corrupt: 'La copie du Gist est abîmée : elle sera remplacée par celle de cet appareil au prochain essai.',
};

let enVol: Promise<ResultatSynchro> | null = null;

/** Une synchronisation complète : lire et fusionner la copie du Gist, puis envoyer si besoin. */
export function synchroniser(opts: { fetchImpl?: typeof fetch; client?: ClientGist; iterations?: number } = {}): Promise<ResultatSynchro> {
  enVol ??= (async () => {
    const jeton = getKey('github');
    const phrase = getKey('sync');
    if (!jeton || !phrase) return { statut: 'inactive' } as const;
    synchroStore.set({ ...synchroStore.get(), enCours: true });
    const etat = await chargerEtatSynchro();
    try {
      const client = opts.client ?? clientGist(jeton, opts.fetchImpl);
      let gist = etat.gistId ? await client.lire(etat.gistId) : null;
      gist ??= await client.trouver();

      let recus = 0;
      let empreinteDistante: string | null = null;
      if (gist) {
        let contenu: ReturnType<typeof lireContenu> = null;
        try {
          contenu = lireContenu(gist);
        } catch (err) {
          if (!(err instanceof GistError && err.code === 'abime')) throw err;
          void log('warn', 'synchro', 'Copie du Gist incomplète, elle sera remplacée', err.detail);
        }
        if (contenu) {
          try {
            const summary = await importBackup(new Blob([fromBase64(contenu.base64)]), phrase);
            recus = summary.changed + summary.kvUpdated.length;
            await rechargerApresImport(summary);
            empreinteDistante = contenu.meta.empreinte;
          } catch (err) {
            if (err instanceof BackupError && err.code !== 'corrupt') throw err;
            void log('warn', 'synchro', 'Copie du Gist illisible, elle sera remplacée', err);
          }
        }
      }

      const exporte = await exportBackup(phrase, { pourSynchro: true, ...(opts.iterations ? { iterations: opts.iterations } : {}) });
      const envoye = empreinteDistante !== exporte.empreinte;
      let gistId = gist?.id;
      if (envoye) {
        const base64 = toBase64(new Uint8Array(await exporte.blob.arrayBuffer()));
        const ecrit = await client.ecrire(
          gist?.id ?? null,
          fichiersAEnvoyer(base64, { app: 'VolleyTracker', format: 1, empreinte: exporte.empreinte, envoyeLe: Date.now() }, gist),
        );
        gistId = ecrit.id;
      }
      await garderEtat({ ...(gistId ? { gistId } : {}), derniere: { at: Date.now(), recus, envoye } });
      void log('info', 'synchro', `Synchronisation faite : ${recus} élément(s) reçu(s), ${envoye ? 'copie envoyée' : 'rien à envoyer'}`);
      return { statut: 'faite', recus, envoye } as const;
    } catch (err) {
      const code = err instanceof GistError || err instanceof BackupError ? err.code : 'autre';
      const message =
        err instanceof BackupError
          ? (MESSAGES_SAUVEGARDE[err.code] ?? err.message)
          : err instanceof GistError
            ? err.message
            : 'Synchronisation impossible. Le détail est dans le journal technique.';
      void log(code === 'reseau' ? 'info' : 'warn', 'synchro', `Synchronisation impossible (${code})`, err instanceof GistError ? err.detail : err);
      await garderEtat({ ...etat, erreur: { at: Date.now(), code, message } });
      return { statut: 'erreur', code, message } as const;
    } finally {
      synchroStore.set({ ...synchroStore.get(), enCours: false });
    }
  })().finally(() => {
    enVol = null;
  });
  return enVol;
}

export class ConfigSynchroError extends Error {}

/** Enregistre le jeton et la phrase, puis lance une première synchronisation. Annule tout si elle échoue. */
export async function activerSynchro(jeton: string, phrase: string, opts: { fetchImpl?: typeof fetch } = {}): Promise<ResultatSynchro> {
  if (!jeton.trim()) throw new ConfigSynchroError('Colle ton jeton GitHub.');
  if (phrase.length < MIN_PASSPHRASE_LENGTH) throw new ConfigSynchroError(`La phrase doit faire au moins ${MIN_PASSPHRASE_LENGTH} caractères.`);
  await saveKey('github', jeton.trim());
  await saveKey('sync', phrase);
  await garderEtat({});
  const r = await synchroniser(opts);
  if (r.statut === 'erreur' && r.code !== 'reseau' && r.code !== 'quota') {
    await deleteKey('github');
    await deleteKey('sync');
  }
  return r;
}

/** Arrête la synchronisation sur cet appareil. Le Gist reste sur GitHub, avec la dernière copie. */
export async function desactiverSynchro(): Promise<void> {
  await deleteKey('github');
  await deleteKey('sync');
  await db.kv.delete(SYNCHRO_KEY);
  synchroStore.set({ etat: {}, enCours: false });
  void log('info', 'synchro', 'Synchronisation arrêtée sur cet appareil');
}

let dernierEssai = 0;

/** Synchronisation automatique : à l'ouverture, au premier plan, au retour du réseau, en quittant l'app. */
export function demarrerSynchroAuto(): () => void {
  const essayer = () => {
    if (configuration() !== 'prete' || !navigator.onLine) return;
    if (Date.now() - dernierEssai < ECART_MIN_MS) return;
    dernierEssai = Date.now();
    void synchroniser();
  };
  void chargerEtatSynchro().then(essayer);
  const onVisibilite = () => {
    // En quittant l'app, on envoie ce qui vient d'être noté, même juste après une synchronisation.
    if (document.visibilityState === 'hidden') dernierEssai = 0;
    essayer();
  };
  window.addEventListener('online', essayer);
  document.addEventListener('visibilitychange', onVisibilite);
  const desabonner = secretsStore.subscribe(() => essayer());
  return () => {
    window.removeEventListener('online', essayer);
    document.removeEventListener('visibilitychange', onVisibilite);
    desabonner();
  };
}
