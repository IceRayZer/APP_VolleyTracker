import { describe, expect, it } from 'vitest';
import { msUntilPacificMidnight, parseDuration } from './http';
import { pickModel, resolveModels } from './models';

describe('parseDuration', () => {
  it('lit les formats des services', () => {
    expect(parseDuration('34s')).toBe(34_000);
    expect(parseDuration('1.5s')).toBe(1_500);
    expect(parseDuration('2m59.56s')).toBe(179_560);
    expect(parseDuration('12')).toBe(12_000);
    expect(parseDuration(undefined)).toBeUndefined();
    expect(parseDuration('n’importe quoi')).toBeUndefined();
  });
});

describe('msUntilPacificMidnight', () => {
  it('reste entre 1 minute et 24 heures', () => {
    const ms = msUntilPacificMidnight(new Date('2026-12-16T12:00:00Z'));
    expect(ms).toBe(20 * 3_600_000); // 4 h du matin à Los Angeles : 20 h avant minuit
  });
});

describe('choix des modèles', () => {
  it('garde le premier modèle préféré qui est accessible', () => {
    const r = resolveModels('gemini', ['gemini-2.5-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']);
    expect(r.coach).toBe('gemini-3.6-flash');
    expect(r.analyse).toBe('gemini-3.5-flash-lite');
  });
  it('le réglage manuel passe avant tout', () => {
    expect(pickModel('gemini', 'coach', { coach: 'mon-modele' }, { coach: 'auto' })).toBe('mon-modele');
    expect(pickModel('gemini', 'coach', {}, { coach: 'auto' })).toBe('auto');
    expect(pickModel('groq', 'coach', {}, {})).toBe('openai/gpt-oss-120b');
  });
});
