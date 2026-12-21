/**
 * Stages and films the questioning of a prisoner (sim/questioningScene.ts): picks open ground, hands the scene to the battle renderer through the battle
 * store, and runs the camera operator (director.ts: the group low, over the shoulder, close on the man) over the same obstacle boxes the raid cutscene uses.
 * Presentation only: it reads the game, never writes it.
 */
import { useBattleStore } from '../../store/battleStore';
import type { Battle } from '../../sim/battleTypes';
import { Director, poseAt, type Box, type V3 } from './director';
import type { BattleRenderer } from './BattleRenderer';

export interface QuestionCamDeps {
  battle: BattleRenderer;
  ground: (x: number, z: number) => number;
  house: () => V3;
  obstacles: () => Box[];
  seed: number;
}

export class QuestionCam {
  active = false;
  private _dir: Director;
  private _t = 0;
  private _battle: Battle | null = null;
  private readonly d: QuestionCamDeps;
  constructor(d: QuestionCamDeps) { this.d = d; this._dir = new Director(d.seed); }

  /** Start the scene (replacing a questioning already playing). */
  begin(b: Battle): void {
    this._dir = new Director(this.d.seed + 17 * b.units.length);
    this._dir.setObstacles(this.d.obstacles(), []);
    this._dir.night = b.night;
    this._t = 0; this._battle = b; this.active = true;
    useBattleStore.getState().playBattle(b);
  }

  /** The scene has ended (or was replaced by a raid): let the camera go. */
  end(): void { this.active = false; this._battle = null; }

  /** Is the battle now playing this scene's? */
  playingMine(): boolean { return this.active && useBattleStore.getState().battle === this._battle; }

  update(dt: number): { eye: V3; look: V3; fov: number } | null {
    const { battle } = this.d;
    if (!this.active || !battle.playing) return null;
    this._t += dt;
    const shot = this._dir.update(this._t, battle.actors(), battle.drainEvents(), this.d.house(), this.d.ground);
    return poseAt(shot, this._t);
  }

  /** QA: what the operator last chose. */
  get kind(): string { return this._dir.shot?.kind ?? ''; }
}
