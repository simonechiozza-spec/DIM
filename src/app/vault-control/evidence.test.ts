import { cleanupDecision, type CleanupInput, type Evidence, type Activity } from './evidence';

const now = Date.parse('2026-01-02T00:00:00Z');
const activities: Activity[] = ['pve', 'pvp', 'boss', 'support'];
const evidence: Evidence[] = activities.flatMap((activity) =>
  ['one', 'two'].map((origin) => ({
    origin, activity, sourceUrl: 'https://example.com/' + origin,
    gameVersion: 'test', checkedAt: '2026-01-01T00:00:00Z',
    verdict: 'inferior' as const, kind: 'measured' as const, reason: 'Synthetic test evidence',
  })));
const input: CleanupInput = {
  protected: false, inSavedBuild: false, inventoryComplete: true,
  buildReferencesChecked: true, replacementId: '2', replacementVerified: true,
  gameVersion: 'test', evidence,
};
describe('cleanupDecision', () => {
  it('only proposes manual reviewable dismantle with full evidence', () => {
    expect(cleanupDecision(input, now).status).toBe('dismantle-candidate');
  });
  it('protects saved builds and protected gear', () => {
    expect(cleanupDecision({ ...input, inSavedBuild: true }, now).status).toBe('keep');
    expect(cleanupDecision({ ...input, protected: true }, now).status).toBe('keep');
  });
  it('rejects stale or wrong-version evidence', () => {
    expect(cleanupDecision(input, now + 8 * 86400000).status).toBe('review');
    expect(cleanupDecision({ ...input, gameVersion: 'new' }, now).status).toBe('review');
  });
  it('requires complete inventory and verified alternatives', () => {
    expect(cleanupDecision({ ...input, inventoryComplete: false }, now).status).toBe('review');
    expect(cleanupDecision({ ...input, replacementVerified: false }, now).status).toBe('review');
    expect(cleanupDecision({ ...input, buildReferencesChecked: false }, now).status).toBe('review');
  });
  it('keeps equipment with documented utility', () => {
    expect(cleanupDecision({ ...input, evidence: [...evidence, { ...evidence[0], verdict: 'useful' }] }, now).status).toBe('keep');
  });
  it('rejects theoretical or single-origin negative evidence', () => {
    expect(cleanupDecision({ ...input, evidence: evidence.map((e) => ({ ...e, kind: 'theory' })) }, now).status).toBe('review');
    expect(cleanupDecision({ ...input, evidence: evidence.map((e) => ({ ...e, origin: 'one' })) }, now).status).toBe('review');
  });
});
