import { config } from '../core/config';
import { h } from '../ui/dom';
import { ALIEN_EMOJI } from '../ui/labels';
import type { BattleState, Shot } from '../core/state';
import { fleeTarget, shotPath } from './shotGeometry';

const SVG_NS = 'http://www.w3.org/2000/svg';

const anim = config.battle.anim;

/** True when the player asked for reduced motion: no transitions or tracers, only position updates and a hit flash. */
export function reducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Runs a Web Animation if supported; `done` runs when it finishes (or at once without support). */
export function play(el: Element, frames: Keyframe[], ms: number, done?: () => void): void {
  if (typeof el.animate !== 'function') {
    done?.();
    return;
  }
  const a = el.animate(frames, { duration: ms, easing: 'ease-out' });
  if (done) a.onfinish = done;
}

interface Sprite {
  el: HTMLElement;
  glyph: HTMLElement;
  x: number;
  y: number;
}

const FARMER_EMOJI = '🧑‍🌾';

function svg(tag: string, attrs: Record<string, string | number>): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

const validShot = (x: Shot): boolean =>
  Array.isArray(x?.from) && Array.isArray(x?.to) && [...x.from, ...x.to].every(Number.isFinite) && typeof x.kind === 'string';

/**
 * Battle overlay over the farm grid: one absolutely-positioned sprite per alien (keyed by id) that
 * persists across renders and glides between tiles with a CSS transform transition. Positions are
 * percentages of the sprite's own size (one tile), so they stay correct when the board resizes.
 * The farmer gets a sprite too, so his pitchfork jabs come from him. An SVG layer in tile units
 * (viewBox = cols × rows) draws each step's shots as short-lived tracers.
 */
export class BattleOverlay {
  readonly el: HTMLElement;
  private readonly fx: SVGElement;
  private sprites = new Map<number, Sprite>();
  private farmer: Sprite | null = null;
  /** Battle step whose shots were last drawn (so a re-render never replays them); -1 when no battle is shown. */
  private shotStep = -1;

  constructor() {
    this.fx = svg('svg', { class: 'battle-fx', preserveAspectRatio: 'none' });
    this.el = h('div', { class: 'battle-layer', 'aria-hidden': 'true', 'data-testid': 'battle-layer' });
    this.el.append(this.fx);
  }

  setStepMs(ms: number): void {
    this.el.style.setProperty('--step-ms', `${ms}ms`);
  }

  render(cols: number, rows: number, battle: BattleState | undefined): void {
    this.el.style.setProperty('--cols', String(cols));
    this.el.style.setProperty('--rows', String(rows));
    const box = `0 0 ${cols} ${rows}`;
    if (this.fx.getAttribute('viewBox') !== box) this.fx.setAttribute('viewBox', box);
    if (!battle) {
      this.clear(false);
      return;
    }
    const reduced = reducedMotion();
    // First render of a battle already under way (e.g. resumed): its last shots are stale, don't draw them.
    if (this.shotStep === -1 && battle.step > 0) this.shotStep = battle.step;
    const live = new Set<number>();
    for (const a of battle.aliens.slice(0, anim.maxSprites)) {
      live.add(a.id);
      const s = this.sprites.get(a.id);
      if (s) this.moveTo(s, a.x, a.y);
      else this.sprites.set(a.id, this.spawn(`alien-sprite alien-${a.type}`, ALIEN_EMOJI[a.type], a.x, a.y, reduced, a.id));
    }
    const fled = new Set(Array.isArray(battle.fled) ? battle.fled : []);
    for (const [id, s] of this.sprites) {
      if (live.has(id)) continue;
      this.sprites.delete(id);
      if (fled.has(id)) this.flee(s, cols, rows, reduced);
      else this.pop(s, reduced);
    }
    const f = battle.farmer;
    if (f && Number.isFinite(f.x) && Number.isFinite(f.y) && !battle.done) {
      if (this.farmer) this.moveTo(this.farmer, f.x, f.y);
      else this.farmer = this.spawn('farmer-sprite', FARMER_EMOJI, f.x, f.y, reduced);
    } else if (this.farmer) {
      this.farmer.el.remove();
      this.farmer = null;
    }
    if (battle.step !== this.shotStep) {
      this.shotStep = battle.step;
      const shots = Array.isArray(battle.shots) ? battle.shots.filter(validShot) : [];
      for (const shot of shots) this.drawShot(shot, reduced);
    }
  }

  /** Tracer (unless reduced motion) plus a red flash/shake on a target that survived the hit. */
  private drawShot(shot: Shot, reduced: boolean): void {
    const target = shot.killed ? undefined : this.sprites.get(shot.targetId);
    if (target) {
      const red = 'drop-shadow(0 0 3px #ff3b3b) sepia(1) saturate(6) hue-rotate(-45deg)';
      const frames: Keyframe[] = reduced
        ? [{ filter: red }, { filter: 'none' }]
        : [
            { filter: red, transform: 'translateX(-12%)' },
            { filter: red, transform: 'translateX(12%)' },
            { filter: 'none', transform: 'translateX(0)' },
          ];
      play(target.glyph, frames, anim.flashMs);
    }
    if (reduced || typeof this.fx.animate !== 'function') return;
    const pts = shotPath(shot);
    const g = svg('g', { class: `shot shot-${shot.kind}`, 'data-kind': shot.kind });
    g.append(svg('polyline', { points: pts.map((p) => p.join(',')).join(' ') }));
    if (shot.kind === 'drone') g.append(svg('circle', { class: 'pad-glow', cx: shot.from[0] + 0.5, cy: shot.from[1] + 0.5, r: 0.45 }));
    if (shot.kind === 'farmer') {
      const tip = pts[pts.length - 1]!;
      g.append(svg('circle', { class: 'jab-flash', cx: tip[0], cy: tip[1], r: 0.22 }));
    }
    this.fx.append(g);
    play(g, [{ opacity: 1 }, { opacity: 0 }], anim.tracerMs, () => g.remove());
  }

  private spawn(cls: string, emoji: string, x: number, y: number, reduced: boolean, id?: number): Sprite {
    const glyph = h('span', { class: 'alien-glyph' }, emoji);
    const el = h('div', id === undefined ? { class: cls, 'data-testid': 'farmer-sprite' } : { class: cls, 'data-id': id }, glyph);
    el.style.transform = this.pos(x, y);
    this.el.insertBefore(el, this.fx); // tracers draw on top
    if (!reduced) play(glyph, [{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 1, transform: 'scale(1)' }], anim.spawnMs);
    return { el, glyph, x, y };
  }

  private moveTo(s: Sprite, x: number, y: number): void {
    s.x = x;
    s.y = y;
    const t = this.pos(x, y);
    if (s.el.style.transform !== t) s.el.style.transform = t;
  }

  /** Flare leaver: glides off past the nearest map edge while fading, then is removed (no kill pop). */
  private flee(s: Sprite, cols: number, rows: number, reduced: boolean): void {
    s.el.classList.add('dying', 'fleeing');
    if (reduced) {
      s.el.remove();
      return;
    }
    const [tx, ty] = fleeTarget(s.x, s.y, cols, rows);
    play(s.el, [
      { transform: this.pos(s.x, s.y), opacity: 1 },
      { transform: this.pos(tx, ty), opacity: 0 },
    ], anim.fleeMs, () => s.el.remove());
  }

  /** Short pop/fade, then the sprite is removed. */
  private pop(s: Sprite, reduced: boolean): void {
    s.el.classList.add('dying');
    if (reduced) {
      s.el.remove();
      return;
    }
    play(s.glyph, [
      { opacity: 1, transform: 'scale(1)', filter: 'none' },
      { opacity: 0.9, transform: 'scale(1.4)', filter: 'drop-shadow(0 0 4px #ff3b3b) brightness(1.6)', offset: 0.4 },
      { opacity: 0, transform: 'scale(1.9)', filter: 'brightness(2)' },
    ], anim.popMs, () => s.el.remove());
  }

  private pos(x: number, y: number): string {
    return `translate(${x * 100}%, ${y * 100}%)`;
  }

  /**
   * Battle gone: drops the live sprites. Unless `hard` (view destroyed), sprites already popping or
   * fleeing and tracers still fading finish their short animations and then remove themselves.
   */
  clear(hard = false): void {
    this.shotStep = -1;
    for (const s of this.sprites.values()) s.el.remove();
    this.sprites.clear();
    this.farmer?.el.remove();
    this.farmer = null;
    if (hard) {
      this.fx.replaceChildren();
      this.el.replaceChildren(this.fx);
    }
  }
}
