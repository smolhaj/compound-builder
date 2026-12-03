/** Review 2: the firsttime script (Mountain West, first raid card, cutscene, aftermath) at 1920x1080. */
import { play as firsttime } from './playQa.firsttime.mjs';
export async function play(A) {
  await A.page.setViewportSize({ width: 1920, height: 1080 });
  const w = A.wizard;
  return firsttime({ ...A, wizard: async o => { await w(o); await A.page.setViewportSize({ width: 1920, height: 1080 }); } });
}
