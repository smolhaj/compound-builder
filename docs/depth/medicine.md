# Depth: medicine and illness

Tone: hard but learnable. A careful household stays ahead; a careless one learns by a bad week, and the card says why. All new rules below are **Standard only** (Cozy never dies, Hardcore is left as it is), like the clinic drag and the neighbor pull-through.

## What already exists
`sim/medical.ts` runs one daily case chain per injury or illness (wound, burn, fracture, frostbite, abscess, infection, dysentery, flu, postpartum, infant): dressings from the kit, a daily infection roll, antibiotic courses (7 days, taken automatically under a policy of "serious only" or "everything"), splints, rehydration salts, a dental kit, birthing kit, medical books (+1 level, learn faster), the medic's practice, the bay, the county hospital, an epidemic with quarantine. `smallFamily.ts` gives the first wound a drag to cover and a clinic second chance. `standardAid.ts` pulls a person back once. The Family tab has a Medical section.

## Evidence (reviewSim expert bot, Standard, 30 worlds, 5 years)
The small families that were wiped died of an infected wound, dysentery from the water and a tooth abscess: every one of those starts with the household owning no antibiotics and no dressings (the shop is a first-week purchase the bot and many players skip). Measured numbers are in the PR.

## What is missing
1. Nothing in the kit at the start for a small household, so the first septic wound is a death sentence.
2. Infection arrives with no warning: a wound is fine one day and septic the next.
3. A course of antibiotics is a free reset: nobody stops early, nothing is wasted, "everything" costs only stock.
4. Many wounded after a raid are treated all at once with no limit on the medic's day and no order.
5. A toothache has no clock: it is painkillers until day 7, then an abscess.

## Mechanics (Standard only)
1. **First-aid kit** (`sim/firstAid.ts`): a household of four or fewer starts with a wound kit (half a medical kit: five dressings and a course's worth) and one loose antibiotics course. Cozy and Hardcore: unchanged. Bigger households buy their own.
2. **Wound signs** (`MedCase.warn`): a wound or burn that would turn septic first goes red, warm and tender. That day's card says "needs cleaning and a dressing today". A dressing or a skilled hand clears it (55 percent + 5 per medicine level, 95 cap, best case a 2 day window); left alone for a second day it infects. The player has a day to buy dressings; a medic sees it coming.
3. **Finish the course** (`MedCase.early`, `Medical.resist`): an infection on antibiotics feels better by day 3. With a hand of Medicine 2 or a medical book on the place the patient is kept on it to day 7 and is cured. Without, they stop early: it comes back in 3 to 8 days (half the time), needs a fresh course, and each early stop or each course spent on a mild case under the "everything" policy adds one to the household's **resistance** (courses heal 12 percent less per point, floor 50 percent; one point fades every 120 days). The card says so; "serious cases" is the default.
4. **Triage and the medic's day** (`careCapacity`): wounds, burns and new courses go worst first. A medic can fully tend `3 + floor(skill / 2)` cases a day (a bay adds 2). The rest wait their turn on a clean cloth: they heal slowly and the card says "waiting, the medic is with someone worse". A second medic or the bay is the answer; raids that leave six wounded now matter.
5. **Toothache is a clock**: from day 3 the card says "this will be an abscess: pull it now". A dental kit in anyone's hands (Medicine 1) or Medicine 3 bare-handed pulls it early at 60 percent + 5 per level; a failed pull leaves it worse. Past day 7 it is the existing abscess.
6. **Sickbed card** (Family tab, Medical section): stage per case (red and warm, course day N of 7, waiting its turn), resistance, and what the medic needs.

## Numbers and how each fails gently
Every failure is a warning first: the red-wound day, the "waiting" line, "felt better, stop early" in the log, the tooth line. No new death is added: new rules make illness slower to start, not deadlier; the standard pull-through still applies once.

## Not done
Chronic daily medicines, dental hygiene stock, bed-rest assignment and a medical library are left (chronic medicines already exist in `body.ts`; books already exist).
