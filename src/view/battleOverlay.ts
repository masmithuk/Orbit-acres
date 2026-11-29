import { config } from '../core/config';
import { h } from '../ui/dom';
import { ALIEN_EMOJI } from '../ui/labels';
import type { BattleState, Shot } from '../core/state';
import { shotPath } from './shotGeometry';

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
}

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
 * An SVG layer in tile units (viewBox = cols × rows) draws each step's shots as short-lived tracers.
 */
export class BattleOverlay {
  readonly el: HTMLElement;
  private readonly fx: SVGElement;
  private sprites = new Map<number, Sprite>();
  /** Battle step whose shots were last drawn (so a re-render never replays them). */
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
      this.clear();
      return;
    }
    const reduced = reducedMotion();
    const live = new Set<number>();
    for (const a of battle.aliens.slice(0, anim.maxSprites)) {
      live.add(a.id);
      let s = this.sprites.get(a.id);
      if (!s) {
        const glyph = h('span', { class: 'alien-glyph' }, ALIEN_EMOJI[a.type]);
        s = { el: h('div', { class: `alien-sprite alien-${a.type}`, 'data-id': a.id }, glyph), glyph };
        s.el.style.transform = this.pos(a.x, a.y);
        this.sprites.set(a.id, s);
        this.el.insertBefore(s.el, this.fx); // tracers draw on top
        if (!reduced) play(glyph, [{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 1, transform: 'scale(1)' }], anim.spawnMs);
        continue;
      }
      const t = this.pos(a.x, a.y);
      if (s.el.style.transform !== t) s.el.style.transform = t;
    }
    for (const [id, s] of this.sprites) {
      if (live.has(id)) continue;
      this.sprites.delete(id);
      this.pop(s, reduced);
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

  /** Drops every sprite and tracer at once (battle over / new run); nothing is left running. */
  clear(): void {
    this.shotStep = -1;
    if (this.sprites.size === 0 && this.el.childElementCount === 1 && !this.fx.firstChild) return;
    this.sprites.clear();
    this.fx.replaceChildren();
    this.el.replaceChildren(this.fx);
  }
}
