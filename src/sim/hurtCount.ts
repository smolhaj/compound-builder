/**
 * Injuries a person carries, sickness left out. A house with the flu in it went on catching it through the night of a raid, and the report named twelve hurt under
 * "3 people were hurt" and over "6 hurt" (play 189): the card's title, its list and its reasons all count by this now. Pure.
 */
const SICK: ReadonlySet<string> = new Set(['flu', 'dysentery', 'infection', 'abscess', 'postpartum', 'infant']);
export const injuries = (n: { hurt: ReadonlyArray<{ what: string; med?: { kind: string } }> }): number => n.hurt.filter(h => !h.med || !SICK.has(h.med.kind)).length;
