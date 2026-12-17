import { z } from 'zod';

/**
 * Petit client de l'API Gist de GitHub, juste ce qu'il faut pour la synchronisation :
 * trouver le Gist de VolleyTracker, le lire, le créer ou le mettre à jour.
 *
 * Le contenu (déjà chiffré, en base64) est découpé en morceaux de 900 000 caractères : l'API rend
 * chaque fichier en entier jusqu'à 1 Mo, donc la lecture n'a besoin d'aucune autre adresse.
 */

export const API_GITHUB = 'https://api.github.com';
export const FICHIER_META = 'volleytracker-synchro.json';
export const PREFIXE_MORCEAU = 'volleytracker-donnees-';
export const TAILLE_MORCEAU = 900_000;
export const DESCRIPTION_GIST = 'VolleyTracker : copie chiffrée de mes données (synchronisation entre mes appareils)';
/** Lien qui prépare un jeton « classique » limité aux Gists. */
export const LIEN_JETON = 'https://github.com/settings/tokens/new?scopes=gist&description=VolleyTracker%20synchronisation';

export type CodeErreurGist = 'jeton' | 'droits' | 'quota' | 'reseau' | 'introuvable' | 'abime' | 'autre';

const MESSAGES: Record<CodeErreurGist, string> = {
  jeton: 'Jeton GitHub refusé ou expiré : crée-en un nouveau et recolle-le.',
  droits: 'Ce jeton n’a pas le droit d’écrire des Gists : coche « gist » en le créant.',
  quota: 'GitHub limite les appels pour l’instant : nouvel essai plus tard, tout seul.',
  reseau: 'Pas de réseau : la synchronisation reprendra au retour de la connexion.',
  introuvable: 'Gist de synchronisation introuvable.',
  abime: 'La copie dans le Gist est incomplète ou abîmée : elle sera remplacée par celle de cet appareil.',
  autre: 'GitHub n’a pas répondu comme prévu. Le détail est dans le journal technique.',
};

export class GistError extends Error {
  constructor(
    readonly code: CodeErreurGist,
    readonly detail?: string,
  ) {
    super(MESSAGES[code]);
    this.name = 'GistError';
  }
}

const fichierSchema = z.object({
  filename: z.string().optional(),
  content: z.string().optional(),
  truncated: z.boolean().optional(),
  size: z.number().optional(),
});

const gistSchema = z.object({
  id: z.string(),
  updated_at: z.string(),
  description: z.string().nullable().optional(),
  files: z.record(z.string(), fichierSchema.nullable()),
});
export type Gist = z.infer<typeof gistSchema>;

export const metaSchema = z.object({
  app: z.literal('VolleyTracker'),
  format: z.literal(1),
  /** Empreinte du contenu envoyé (voir exportBackup) : un appareil déjà à jour n'envoie rien. */
  empreinte: z.string(),
  morceaux: z.number().int().min(1),
  envoyeLe: z.number(),
});
export type MetaSynchro = z.infer<typeof metaSchema>;

export interface ClientGist {
  trouver(): Promise<Gist | null>;
  lire(id: string): Promise<Gist | null>;
  ecrire(id: string | null, fichiers: Record<string, { content: string } | null>): Promise<Gist>;
}

export function clientGist(jeton: string, fetchImpl: typeof fetch = (...a) => fetch(...a)): ClientGist {
  const appel = async (chemin: string, init: RequestInit = {}): Promise<unknown> => {
    let res: Response;
    try {
      res = await fetchImpl(`${API_GITHUB}${chemin}`, {
        ...init,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${jeton}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        },
      });
    } catch (err) {
      throw new GistError('reseau', err instanceof Error ? err.message : String(err));
    }
    if (res.ok) return res.json();
    const texte = await res.text().catch(() => '');
    if (res.status === 401) throw new GistError('jeton', texte.slice(0, 300));
    if (res.status === 403 || res.status === 429) {
      throw new GistError(res.headers.get('x-ratelimit-remaining') === '0' || res.status === 429 ? 'quota' : 'droits', texte.slice(0, 300));
    }
    if (res.status === 404) throw new GistError('introuvable', texte.slice(0, 300));
    throw new GistError('autre', `HTTP ${res.status} ${texte.slice(0, 300)}`);
  };

  const lireGist = async (id: string): Promise<Gist | null> => {
    try {
      const parsed = gistSchema.safeParse(await appel(`/gists/${encodeURIComponent(id)}`));
      if (!parsed.success) throw new GistError('autre', 'réponse inattendue');
      return parsed.data;
    } catch (err) {
      if (err instanceof GistError && err.code === 'introuvable') return null;
      throw err;
    }
  };

  return {
    async trouver() {
      for (let page = 1; page <= 5; page += 1) {
        const liste = z.array(gistSchema).safeParse(await appel(`/gists?per_page=100&page=${page}`));
        if (!liste.success) throw new GistError('autre', 'liste inattendue');
        const trouve = liste.data.find((g) => g.files[FICHIER_META] !== undefined);
        if (trouve) return lireGist(trouve.id);
        if (liste.data.length < 100) return null;
      }
      return null;
    },
    lire: lireGist,
    async ecrire(id, fichiers) {
      const corps = id ? { files: fichiers } : { description: DESCRIPTION_GIST, public: false, files: fichiers };
      const parsed = gistSchema.safeParse(
        await appel(id ? `/gists/${encodeURIComponent(id)}` : '/gists', { method: id ? 'PATCH' : 'POST', body: JSON.stringify(corps) }),
      );
      if (!parsed.success) throw new GistError('autre', 'réponse inattendue');
      return parsed.data;
    },
  };
}

/** Découpe le contenu en morceaux, et marque pour suppression les morceaux en trop d'une version plus longue. */
export function fichiersAEnvoyer(base64: string, meta: Omit<MetaSynchro, 'morceaux'>, existant?: Gist | null): Record<string, { content: string } | null> {
  const morceaux: string[] = [];
  for (let i = 0; i < base64.length; i += TAILLE_MORCEAU) morceaux.push(base64.slice(i, i + TAILLE_MORCEAU));
  if (morceaux.length === 0) morceaux.push('');
  const fichiers: Record<string, { content: string } | null> = {
    [FICHIER_META]: { content: JSON.stringify({ ...meta, morceaux: morceaux.length } satisfies MetaSynchro, null, 2) },
  };
  morceaux.forEach((m, i) => {
    fichiers[nomMorceau(i)] = { content: m };
  });
  for (const nom of Object.keys(existant?.files ?? {})) {
    if (nom.startsWith(PREFIXE_MORCEAU) && !(nom in fichiers)) fichiers[nom] = null;
  }
  return fichiers;
}

export function nomMorceau(i: number): string {
  return `${PREFIXE_MORCEAU}${String(i + 1).padStart(3, '0')}.txt`;
}

/** Relit le contenu du Gist : la méta, puis les morceaux recollés. Null si ce n'est pas un Gist de VolleyTracker. */
export function lireContenu(g: Gist): { meta: MetaSynchro; base64: string } | null {
  const brut = g.files[FICHIER_META]?.content;
  if (!brut) return null;
  let meta: MetaSynchro;
  try {
    const parsed = metaSchema.safeParse(JSON.parse(brut));
    if (!parsed.success) return null;
    meta = parsed.data;
  } catch {
    return null;
  }
  let base64 = '';
  for (let i = 0; i < meta.morceaux; i += 1) {
    const f = g.files[nomMorceau(i)];
    if (!f || f.truncated || f.content === undefined) throw new GistError('abime', `morceau ${i + 1} sur ${meta.morceaux}`);
    base64 += f.content;
  }
  return { meta, base64 };
}
