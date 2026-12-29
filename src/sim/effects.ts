/**
 * What each disaster does beyond the outside world's services (GDS §4; the
 * research in docs/research_disasters.md). The collapse clock says what
 * breaks out there; these say what it does to the place itself: wells that
 * fail in a drought, a winter that doesn't end after an eruption or an
 * impact, ash on long roofs, a fire front that takes what's close to the
 * timber, a sickness that comes in with strangers, neighbors who are simply
 * gone. Pure.
 */
import { sentenceName } from './kindName';
import { domeImmune } from './domeShelter';
import { heatWellYield } from './slowClimate';
import { waterWarYield } from './waterWar';
import { medicalBay } from './richSinks';
import { bayMul } from './runGates';
import { burnStructure, isFinished } from './construction';
import { insuranceClaim } from './paperwork';
import { emberFactor } from './housingStyles';
import { emberK } from './houseHardening';
import { isHome } from './blueprints';
import { burnChance } from './fireRisk';
import { mulberry32 } from './rng';
import type { GameState, Structure } from './state';
import { startAftermath } from './fireAftermath';
import { threatOn } from './threatState';
import { fxDaily, fxMedical, fxStructureDamage, fxSupplyMods } from './disasterFx';
import { feltDaily } from './felt/daily';
import { aquiferK } from './landGives';
import { fireWaterAt } from './farmPond';
import { droughtWellFix } from './droughtWell';
import { fireDepthOn, fireMult, frontDue, stanceOf } from './fireResponse';
import { adultsOf } from './felt/cardFx';

/** Growing-season and warmth factor after a full exchange: 1–3 years of nuclear winter. */
export function winterFactor(s: GameState): { grow: number; cold: number } {
  if (s.disaster.kind !== 'nuclear' || s.disaster.variant !== 'exchange' || s.clock.t < s.disaster.hitAt) return { grow: 1, cold: 0 };
  const years = (s.clock.t - s.disaster.hitAt) / 365;
  const k = years < 1 ? 1 : years < 2.5 ? 1 - (years - 1) / 1.5 : 0;
  return { grow: 1 - 0.8 * k, cold: 0.5 * k };
}

const since = (s: GameState) => s.disaster.kind ? s.clock.t - s.disaster.hitAt : -1;
const hit = (s: GameState, ...k: string[]) => !!s.disaster.kind && k.includes(s.disaster.kind) && s.clock.t >= s.disaster.hitAt;

/** Wells: share of their yield left (drought draws the water table down). */
export function wellYield(s: GameState, kind: string): number {
  return wellYieldDisaster(s, kind) * aquiferK(s, kind);   // (the water table through dry and wet years: sim/landGives.ts, Standard only)
}
function wellYieldDisaster(s: GameState, kind: string): number {
  if (hit(s, 'water_war')) return waterWarYield(s.disaster.variant, kind, since(s));   // (the compact broke, or the aquifer fell: sim/waterWar.ts)
  if (hit(s, 'runaway_heat')) return heatWellYield(s, kind);   // (the water table falls over years: sim/slowClimate.ts)
  if (!hit(s, 'drought')) return 1;
  const d = since(s);
  const fix = droughtWellFix(s);   // (Standard: the well work the family paid for or did by hand, sim/droughtWell.ts)
  if (fix.floor > 0) return Math.max(kind === 'well_hand' ? 0 : 0.35, fix.floor, kind === 'well_hand' ? Math.max(0, 1 - d / 45) : 1 - d / 200);
  const dd = Math.max(0, d - fix.delay);
  return kind === 'well_hand' ? Math.max(0, 1 - dd / 45) : Math.max(0.35, 1 - dd / 200);
}

/** The growing season and the cold: a nuclear winter, an ash winter (1–2 years), an impact winter (2–3), drought. */
export function climate(s: GameState): { grow: number; cold: number } {
  const n = winterFactor(s);
  const d = since(s);
  let grow = n.grow, cold = n.cold;
  if (hit(s, 'ash_winter')) { const k = d < 365 ? 1 : d < 730 ? 1 - (d - 365) / 365 : 0; grow = Math.min(grow, 1 - 0.75 * k); cold = Math.max(cold, 0.4 * k); }
  if (hit(s, 'asteroid')) { const k = d < 730 ? 1 : d < 1100 ? 1 - (d - 730) / 370 : 0; grow = Math.min(grow, 1 - 0.9 * k); cold = Math.max(cold, 0.6 * k); }
  if (hit(s, 'drought')) {
    // a garden on stored water (a cistern or tank with water in it) gets by; on the creek alone it withers
    const stored = s.utilities.storedL > 2000;
    grow = Math.min(grow, stored ? 0.75 : 0.3);
  }
  // a famine year (sim/threats.ts): a poor harvest across the county, up to a third off at full strength
  const famine = threatOn(s, 'famine');
  grow *= 1 - 0.35 * famine;
  const m = fxSupplyMods(s);
  return { grow: grow * m.grow, cold: cold + m.cold };
}

/** How catching the sickness is: per contact at the gate, and spread at home per sick person a day. */
export function contagion(s: GameState): { contact: number; spread: number } {
  return fxMedical(s);   // (sim/disasters/pandemic.ts, bioweapon.ts)
}

/** Someone catches it (from a contact at the gate). */
export function infect(s: GameState, r: () => number, from: string): string | null {
  const sick = s.personState.map((ps, i) => [ps, i] as const).filter(([ps]) => ps.needs.died == null && !ps.needs.hurt.some(h => h.what === 'fever'));
  if (!sick.length) return null;
  const [ps, i] = sick[Math.floor(r() * sick.length)];
  ps.needs.hurt.push({ what: 'fever', sev: s.disaster.kind === 'bioweapon' ? 75 : 45 });
  return `${s.people[i].first} has a fever (${from}).`;
}

/**
 * Once a day. The one-time blows (ash on the roofs, the fire front, the
 * vanishing) and the daily ones (the sickness spreading at home). Returns lines for the log.
 */
export function effectsDay(s: GameState): string[] {
  const d = s.disaster;
  if (!d.kind || s.clock.t < d.hitAt) return [];
  const day = Math.floor(since(s));
  const r = mulberry32(s.seed * 6007 + day * 3 + 1);
  const out: string[] = [];
  const once = (key: string) => { if (d.done?.includes(key)) return false; (d.done ??= []).push(key); return true; };
  // (ash on the roofs is a daily load clock now: sim/disasters/ashShared.ts structureDamage, sim/ashfall.ts)
  // the fire front: buildings burn by the fuel around them (trees close in, measured by the world); bunkers and stone don't
  if (d.kind === 'wildfire' && frontDue(s, day) && once('fire_front')) {
    const fuel = d.fuel ?? {};
    const deep = fireDepthOn(s), stance = stanceOf(s) ?? 'go', adults = adultsOf(s).length;   // (Standard: what burns follows the stand taken, sim/fireResponse.ts)
    let homeBurned = false;
    const burnedNow: Structure[] = [];
    for (const st of s.structures.filter(isFinished)) {
      if (st.kind.startsWith('bunker_') || st.kind === 'root_cellar') continue;
      const near = fuel[st.id] ?? 6;
      const home = isHome(st.kind), p = burnChance(near, emberFactor(st.kind), home ? emberK(s) : 1) * (deep ? fireMult(s, home, stance, adults, fireWaterAt(s, [st.x, st.z])) : 1);   // stone, earth and steel shed the embers (sim/housingStyles.ts)
      if (r() > p || domeImmune(s, 'fire', { structure: st })) continue;   // the fire stops at the shell of a standing, powered arcology (sim/domeShelter.ts)
      if (!burnStructure(s, st)) continue;
      if (home) homeBurned = true;
      burnedNow.push(st);
      out.push(st.kind === 'well_drilled' ? 'The pump house over the drilled well burned. The bore and the pump down it came through; the pump house, pressure tank and controls have to be redone.'
        : st.kind === 'well_hand' ? 'The well house burned. The stoned shaft and the hand pump came through; it needs a new roof.' : /^(garden|field|orchard)/.test(st.kind) ? `The ${sentenceName(st.kind)} burned: the grass fire went right through it.`
        : `The ${sentenceName(st.kind)} burned: embers in the timber${near > 8 ? ' right up against it' : ''}.`);
      const paid = deep ? null : insuranceClaim(s, st, st.kind.startsWith('well_') ? 0.2 : 1);   // (Standard: the claim is a decision chain, sim/fireAftermath.ts)
      if (paid) out.push(paid);
    }
    if (deep) startAftermath(s, 'wildfire', burnedNow, true);
    if (deep && stance === 'stay' && homeBurned) {
      const a = adultsOf(s);
      if (a.length) { const v = a[Math.floor(r() * a.length)]; v.ps.needs.hurt.push({ what: 'burns fighting the fire', sev: 30 }); out.push(`${v.p.first} was burned fighting for the house, and it burned anyway.`); }
    }
    const pumped = deep && stance === 'stay' && adults > 0 && s.structures.some(st => fireWaterAt(s, [st.x, st.z]) > 0);
    if (!out.length) out.push(deep && stance !== 'go' ? 'The fire went around: every building is standing. Wet roofs and a held line saved it.' : 'The fire went around: every building is standing. The cleared ground saved it.');
    if (pumped) out.push(`The hoses drew on the ${s.site.creek ? 'creek' : 'pond'} all through it: a little more water on every roof near it.`);
  }
  // the unknown: half the neighbors are simply gone
  if (d.kind === 'unknown' && once('vanished')) {
    for (const n of s.neighbors) if (r() < 0.5) { n.status = 'gone'; out.push(`${n.name[0].toUpperCase() + n.name.slice(1)} are gone. Their trucks are still in the drive.`); }
  }
  // the kind's own daily teeth and its damage to buildings (sim/disasters/<kind>.ts)
  const fctx = { day, r: mulberry32(s.seed * 6011 + day * 5 + 3), once };
  out.push(...fxStructureDamage(s, fctx), ...fxDaily(s, fctx), ...feltDaily(s, fctx));
  // sickness spreads at home (a medical bay lets you keep the sick apart)
  const c = contagion(s);
  if (c.spread > 0) {
    const sick = s.personState.filter(ps => ps.needs.died == null && ps.needs.hurt.some(h => h.what === 'fever')).length;
    const bay = medicalBay(s);
    for (let k = 0; k < sick; k++) if (r() < c.spread * (bay ? bayMul(s, 0.25) : 1) * (s.medical?.epidemic?.quarantine ? 0.4 : 1)) { const l = infect(s, r, 'caught it at home'); if (l) out.push(l); }
  }
  return out;
}
