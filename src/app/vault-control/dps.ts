/** Theoretical single-weapon model, not measured game DPS. */
export interface DamageModel {
  damagePerShot: number;
  magazine: number;
  totalAmmo: number;
  roundsPerMinute: number;
  reloadSeconds: number;
  windowSeconds: number;
  sourceUrl: string;
  gameVersion: string;
}
export function simulateDamage(m: DamageModel) {
  const values = [m.damagePerShot, m.magazine, m.totalAmmo, m.roundsPerMinute,
    m.reloadSeconds, m.windowSeconds];
  if (!values.every(Number.isFinite) || m.damagePerShot <= 0 ||
      !Number.isSafeInteger(m.magazine) || m.magazine <= 0 ||
      !Number.isSafeInteger(m.totalAmmo) || m.totalAmmo < 0 ||
      m.totalAmmo > 100000 || m.roundsPerMinute <= 0 ||
      m.reloadSeconds < 0 || m.windowSeconds <= 0 ||
      !m.sourceUrl.startsWith('https://') || !m.gameVersion.trim()) {
    throw new Error('Parametri DPS non validi o privi di fonte');
  }
  let time = 0;
  let shots = 0;
  const interval = 60 / m.roundsPerMinute;
  while (shots < m.totalAmmo && time < m.windowSeconds) {
    shots++;
    time += interval;
    if (shots % m.magazine === 0 && shots < m.totalAmmo) {
      time += m.reloadSeconds;
    }
  }
  const damage = shots * m.damagePerShot;
  return { shots, damage, dps: damage / m.windowSeconds,
    kind: 'theory' as const, sourceUrl: m.sourceUrl, gameVersion: m.gameVersion };
}
