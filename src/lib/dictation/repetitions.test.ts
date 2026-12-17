import { describe, expect, it } from 'vitest';
import { filtrerRepetitions, fusionnerCumulatifs, partieNeuve, sansBoucles } from './repetitions';
import { joinSegment } from './text';
import type { DictationState } from './types';

type Evt = ['final', string, boolean?] | ['interim', string] | ['etat', DictationState];

/** Rejoue une dictée comme l'éditeur l'écrirait (texte au bout, raccords de text.ts). */
function dicter(evts: Evt[]) {
  let texte = '';
  let apercu = '';
  let signale = 0;
  const h = filtrerRepetitions(
    {
      onInterim: (t) => (apercu = t),
      onFinal: (t, c) => (texte += joinSegment(texte, t, '', c)),
      onState: () => {},
      onError: () => {},
    },
    (n) => (signale = n),
  );
  for (const e of evts) {
    if (e[0] === 'final') h.onFinal(e[1], e[2] ?? false);
    else if (e[0] === 'interim') h.onInterim(e[1]);
    else h.onState(e[1]);
  }
  return { texte, apercu, signale };
}

const S1 = 'Mes services passaient bien.';
const S2 = 'Le coach m’a dit de monter les mains au contre.';
const S3 = 'Est-ce que je dois reculer en réception ?';

describe('répétitions de la dictée', () => {
  it('texte définitif renvoyé en entier à chaque pause : chaque phrase une seule fois', () => {
    const r = dicter([
      ['final', S1],
      ['final', `${S1} ${S2}`, true],
      ['final', `${S1} ${S2} ${S3}`, true],
      ['etat', 'idle'],
    ]);
    expect(r.texte).toBe(`${S1} ${S2} ${S3}`);
    expect(r.signale).toBe(2);
  });

  it('morceaux normaux (seulement le neuf) : rien ne change', () => {
    const r = dicter([
      ['final', S1],
      ['final', ` ${S2}`, true],
      ['final', S3],
      ['etat', 'idle'],
    ]);
    expect(r.texte).toBe(`${S1} ${S2} ${S3}`);
    expect(r.signale).toBe(0);
  });

  it('même morceau envoyé deux fois (Android) : écrit une fois', () => {
    expect(dicter([['final', 'je rate mes manchettes'], ['final', 'je rate mes manchettes']]).texte).toBe('Je rate mes manchettes');
  });

  it('boucle du modèle dans un seul morceau', () => {
    expect(dicter([['final', `${S1} ${S1} ${S1} ${S2}`]]).texte).toBe(`${S1} ${S2}`);
    expect(sansBoucles('je rate mes manchettes je rate mes manchettes je rate mes manchettes')).toBe('je rate mes manchettes');
  });

  it('nouveau tour qui recommence par la phrase déjà écrite, en double', () => {
    const r = dicter([
      ['final', S1],
      ['final', `${S1} ${S2}`, true],
      ['final', `${S2} ${S2} ${S3}`],
    ]);
    expect(r.texte).toBe(`${S1} ${S2} ${S3}`);
  });

  it('dictée sans ponctuation (navigateur) renvoyée en cumulé', () => {
    const r = dicter([
      ['final', 'mes services passaient bien'],
      ['final', 'mes services passaient bien le coach m’a dit de monter les mains'],
    ]);
    expect(r.texte).toBe('Mes services passaient bien le coach m’a dit de monter les mains');
  });

  it('chevauchement : la fin déjà écrite n’est pas recopiée', () => {
    const r = dicter([
      ['final', 'Il faut monter les mains au contre'],
      ['final', 'les mains au contre et sauter plus tôt.'],
    ]);
    expect(r.texte).toBe('Il faut monter les mains au contre et sauter plus tôt.');
  });

  it('ponctuation déjà écrite : pas de point en double', () => {
    expect(partieNeuve([S1], `${S1} ${S2}`)).toBe(` ${S2}`);
    expect(partieNeuve(['Mes services passaient bien'], `${S1} ${S2}`)).toBe(`. ${S2}`);
  });

  it('les répétitions courtes et voulues restent', () => {
    expect(dicter([['final', 'Allez allez, plus vite plus vite !']]).texte).toBe('Allez allez, plus vite plus vite !');
    expect(dicter([['final', 'Je saute.'], ['final', 'Je saute plus haut.']]).texte).toBe('Je saute. Je saute plus haut.');
    expect(dicter([['final', 'Oui.'], ['final', 'Oui.']]).texte).toBe('Oui. Oui.');
    expect(dicter([['final', 'Je dois monter les mains.'], ['final', 'Je dois monter les mains plus vite.']]).texte).toBe(
      'Je dois monter les mains. Je dois monter les mains plus vite.',
    );
  });

  it('l’aperçu ne remontre pas ce qui est déjà écrit', () => {
    const r = dicter([
      ['final', S1],
      ['interim', `${S1} Le coach m’a`],
    ]);
    expect(r.apercu.trim()).toBe('Le coach m’a');
    expect(dicter([['final', S1], ['interim', S1]]).apercu).toBe('');
  });

  it('l’aperçu de la première phrase ne boucle pas non plus', () => {
    expect(dicter([['interim', 'je voudrais bosser ma réception je voudrais bosser ma réception']]).apercu).toBe(
      'je voudrais bosser ma réception',
    );
  });

  it('renvoi avec un mot corrigé au passage : la phrase n’est pas recopiée', () => {
    const r = dicter([
      ['final', 'Je voudrais travailler ma réception en match cet hiver.'],
      ['final', 'Je voudrais travailler ma réception en matchs cet hiver. Et aussi mon service.'],
    ]);
    expect(r.texte).toBe('Je voudrais travailler ma réception en match cet hiver. Et aussi mon service.');
    // Sous 8 mots, il faut l'identique : deux phrases courtes voisines restent toutes les deux.
    expect(dicter([['final', 'Je sers bien.'], ['final', 'Je sers mal.']]).texte).toBe('Je sers bien. Je sers mal.');
  });

  it('iPhone : le texte entier redonné à chaque résultat n’est gardé qu’une fois', () => {
    const a = 'je voudrais travailler ma réception';
    expect(fusionnerCumulatifs([a, `${a} et mon service`, `${a} et mon service en match`])).toBe(`${a} et mon service en match`);
    expect(fusionnerCumulatifs([a, a])).toBe(a);
    // Des morceaux qui se suivent (ordinateur) restent mis bout à bout.
    expect(fusionnerCumulatifs(['je rate mes manchettes', ' quand le service flotte'])).toBe('je rate mes manchettes quand le service flotte');
  });
});
