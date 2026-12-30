import { parseLayout } from './sim/layout';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { webglAvailable } from './engine/perf/webgl';
import { ContextLost, NoWebGL, SaveFailBanner } from './ui/safety/safety';
import { useContextLost } from './ui/safety/safetyUtil';
// the three.js world is its own chunk: the page, the title screen and the loading screen draw while it downloads
const GameCanvas = lazy(() => import('./game/GameCanvas').then(m => ({ default: m.GameCanvas })));
import * as pieces from './ui/windowPieces';
import { useSaveDialog } from './store/saveDialogStore';
import { useBattleStore } from './store/battleStore';
import { Hud } from './ui/Hud';
import { LoadingScreen } from './ui/LoadingScreen';
import { PerfNotice } from './ui/PerfNotice';
import { Ticker } from './ui/Ticker';
import { BreakingBanner } from './ui/hud/BreakingBanner';
import { ToastStack } from './ui/hud/ToastStack';
import { CrisisDim } from './ui/hud/CrisisDim';
import { WelcomeCard } from './ui/hud/Feedback';
import { topTier } from './sim/overlayQueue';
import { RoadAlert } from './ui/RoadPanel';
import { TitleScreen } from './ui/feel/TitleScreen';
import { RecapCard } from './ui/feel/RecapCard';
import { PurchaseToast, MilestoneCard } from './ui/feel/PurchaseToast';
import { useOverlayPlan } from './ui/feel/useOverlayPlan';
import { startFeedback } from './ui/feel/feedbackWatcher';
import { useFeelStore } from './store/feelStore';
import { useGameStore } from './store/gameStore';
import { useWorldStore } from './store/worldStore';
import { useLayoutRoot } from './ui/useLayout';
import { loadSave, AUTOSAVE } from './sim/save/saveSystem';
import { startAutosave, useSaveStatus } from './store/saveStatus';
import { newGame } from './sim/state';
import { makeLotSite } from './sim/lotListing';
import type { LotKind } from './sim/lots';
import { CLASSIC, HOME_RECT, listings, ANY_WISH, type Acres } from './sim/site';
import type { RegionId } from './sim/regions';

const ShopWindow = pieces.shop.show('ShopWindow'), SetupScreen = pieces.setup.show('SetupScreen'), SaveLoadDialog = pieces.saves.show('SaveLoadDialog'), SchedulePanel = pieces.schedule.show('SchedulePanel');
const CutsceneOverlay = pieces.raidCards.show('CutsceneOverlay'), BattleOverlay = pieces.raidCards.show('BattleOverlay'), GateCard = pieces.raidCards.show('GateCard');
const HitMoment = pieces.disasterCards.show('HitMoment'), FeltCard = pieces.disasterCards.show('FeltCard'), DayCard = pieces.disasterCards.show('DayCard'), ReportCard = pieces.disasterCards.show('ReportCard');

/**
 * Boot: resume the autosave if there is one; `?seed=N` or `?new` starts a
 * fresh game instead (QA shots always pass a seed).
 */
export default function App() {
  const [ready, setReady] = useState(false);
  useLayoutRoot();
  useEffect(() => {
    let stop: (() => void) | undefined;
    const q = new URLSearchParams(location.search);
    const fresh = q.has('seed') || q.has('new');
    const stopSave = startAutosave();
    (fresh ? Promise.resolve(null) : loadSave(AUTOSAVE)).then(rec => {
      const saved = rec?.state ?? null;
      if (rec?.recovered) console.warn('[cb] the autosave was unreadable; resumed from the backup copy');
      if (rec) useSaveStatus.getState().setLoadedAt(rec.savedAt);
      // QA: ?lot=gorge&relief=9&acres=40&region=mountain_west&seed=3 starts a place on that lot archetype
      const lotKind = q.get('lot') as LotKind | null;
      const lotSite = lotKind ? makeLotSite({ kind: lotKind, relief: Number(q.get('relief') ?? 8), acres: Number(q.get('acres') ?? 40) as Acres, region: (q.get('region') ?? 'mountain_west') as RegionId, seed: Number(q.get('lotseed') ?? 3), outlier: q.has('outlier'), creek: q.has('lotcreek'), cutbank: q.has('lotcut'), flip: q.get('flip') === '-1' ? -1 : 1, elevM: Number(q.get('elev') ?? 2000), layout: parseLayout(q.get('lay')) }) : null;
      // QA: ?region=plains (no lot) is the classic forty in that region; &drive puts the gravel drive in (the road works are drawn only once it is built)
      // QA: ?seed=2&listing=mountain_west.4 starts on that real listing of the market (region.index, the seed is the game seed): the scene the audit (sim/sceneAudit) walked
      const lst = q.get('listing')?.split('.'), listed = lst && !lotSite ? listings(Number(q.get('seed') ?? 1), lst[0] as RegionId, ANY_WISH, 6, 5_000_000)[Number(lst[1] ?? 0)] : null;
      const regionSite = !lotSite && !listed && q.has('region') ? { ...CLASSIC, region: q.get('region') as RegionId, creek: !q.has('nocreek'), acres: Number(q.get('acres') ?? 40) as Acres, home: HOME_RECT[Number(q.get('acres') ?? 40) as Acres], timber: Number(q.get('timber') ?? 1), layout: parseLayout(q.get('lay')) } : null;
      // QA: &lay=facing:N,creek:front,road:cornerL,woods:belt,camp:back lays the place another way (sim/layout.ts)
      const qaSite = lotSite ?? listed ?? regionSite;
      if (qaSite && q.has('drive')) qaSite.improvements = { ...qaSite.improvements, drive: true };
      const game = saved ?? (qaSite ? newGame(useWorldStore.getState().seed, undefined, undefined, { site: qaSite }) : newGame(useWorldStore.getState().seed));
      if (!saved && q.has('bridgedown')) game.roadBridge = { down: true, due: null };   // QA: the bridge on the way in, brought down
      // a saved game is picked up paused: Continue shows "Where we left off" and the clock waits for the answer
      const resumeSpeed = saved ? saved.clock.speed : 0;
      if (saved && !fresh) game.clock = { ...game.clock, speed: 0 };
      useGameStore.getState().load(game);
      useFeelStore.getState().setRecap(null, resumeSpeed);
      if (q.has('new')) useGameStore.getState().openSetup(true);   // QA: straight to the new-game screen
      else if (!q.has('seed')) useFeelStore.getState().setTitle(true, !!saved);   // the title screen: Continue (if a save) and New game
      stop = startFeedback();
      setReady(true);
    });
    // a hidden tab pauses the clock (the sim must not run where nobody can see it); coming back leaves it paused
    const hide = () => {
      if (document.visibilityState !== 'hidden') return;
      const st = useGameStore.getState();
      if (st.game.clock.speed > 0) st.setSpeed(0);
    };
    document.addEventListener('visibilitychange', hide);
    return () => { stop?.(); stopSave(); document.removeEventListener('visibilitychange', hide); };
  }, []);
  const gl = useMemo(() => webglAvailable(), []);
  const { lost, count: lossCount } = useContextLost();
  const [waitedFor, setWaitedFor] = useState(0);   // "Wait a bit": the notice is put away for this loss; the next loss (a new count) shows it again
  const waiting = waitedFor === lossCount;
  const setup = useGameStore(s => s.setupOpen);
  const shop = useGameStore(s => s.shopOpen);
  const schedule = useGameStore(s => s.scheduleOpen);
  const raid = useGameStore(s => s.cutscene !== null);
  const title = useFeelStore(s => s.title);
  const plan = useOverlayPlan();
  const A = useWorldStore(w => w.layout) === 'a';
  const phase = useGameStore(s => s.game.disaster.phase);
  const saveOpen = useSaveDialog(s => s.open), fighting = useBattleStore(s => s.battle !== null);
  // trouble in the county: the gate, raid and disaster cards come in now, not on the frame they are needed
  useEffect(() => { if (ready && phase !== 'peace') { void pieces.raidCards.load(); void pieces.disasterCards.load(); } }, [ready, phase]);
  const darkDay = phase === 'warning' || phase === 'impact' || phase === 'survival';   // (the sky is already smoke-dimmed: the card's backdrop dims less)
  const dim = A && !raid && (plan.feltCard || plan.hitMoment || plan.gate);
  // a new place (another seed or listing) is a new world
  const worldKey = useGameStore(s => `${s.game.seed}:${s.game.site.id}:${s.game.site.creek}:${s.game.site.lot?.kind ?? ''}${s.game.site.lot?.seed ?? ''}${JSON.stringify(s.game.site.layout ?? '')}`);
  const clean = new URLSearchParams(location.search).has('clean');
  if (!gl) return <NoWebGL />;
  if (!ready) return null;
  return (
    <>
      <Suspense fallback={null}><GameCanvas key={worldKey} /></Suspense>
      <SaveFailBanner />
      {lost && !waiting && <ContextLost onWait={() => setWaitedFor(lossCount)} />}
      <LoadingScreen />
      {!A && <PerfNotice />}
      {!raid && !title && !(setup && !clean) && <Hud />}   {/* (the new-game screen sits on the empty world: no goal card or chips from a game that has not started) */}
      {!clean && !raid && !A && <PurchaseToast />}
      {!clean && !raid && plan.milestone && <MilestoneCard />}
      {!clean && !raid && !A && <Ticker />}
      {!clean && !raid && !title && A && <>
        <BreakingBanner blocked={topTier(plan) !== null} />
        <ToastStack blocked={topTier(plan) !== null} />
        {plan.welcome && <WelcomeCard queued />}
        <CrisisDim on={dim} light={darkDay} />
      </>}
      {!clean && !raid && fighting && <BattleOverlay />}
      {!clean && raid && <CutsceneOverlay />}
      {!clean && plan.gate && <GateCard />}
      {!clean && !raid && !title && <RoadAlert />}
      {!clean && plan.ending && <ReportCard />}
      {!clean && !raid && plan.hitMoment && <HitMoment />}
      {!clean && plan.dayCard && <DayCard />}
      {!clean && !raid && plan.feltCard && <FeltCard />}
      {shop && !clean && !raid && <ShopWindow />}
      {schedule && !clean && <SchedulePanel />}
      {setup && !clean && <SetupScreen />}
      {!clean && plan.recap && <RecapCard />}
      {!clean && <TitleScreen />}
      {!clean && saveOpen && <SaveLoadDialog />}
    </>
  );
}
