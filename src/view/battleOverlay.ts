import { config } from '../core/config';
import { h } from '../ui/dom';
import { ALIEN_EMOJI } from '../ui/labels';
import type { BattleState } from '../core/state';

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

/**
 * Battle overlay over the farm grid: one absolutely-positioned sprite per alien (keyed by id) that
 * persists across renders and glides between tiles with a CSS transform transition. Positions are
 * percentages of the sprite's own size (one tile), so they stay correct when the board resizes.
 */
export class BattleOverlay {
  readonly el: HTMLElement;
  private sprites = new Map<number, Sprite>();

  constructor() {
    this.el = h('div', { class: 'battle-layer', 'aria-hidden': 'true', 'data-testid': 'battle-layer' });
  }

  setStepMs(ms: number): void {
    this.el.style.setProperty('--step-ms', `${ms}ms`);
  }

  render(cols: number, rows: number, battle: BattleState | undefined): void {
    this.el.style.setProperty('--cols', String(cols));
    this.el.style.setProperty('--rows', String(rows));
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
        this.el.append(s.el);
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
  }

  /** Short pop/fade, then the sprite is removed. */
  private pop(s: Sprite, reduced: boolean): void {
    s.el.classList.add('dying');
    if (reduced) {
      s.el.remove();
      return;
    }
    play(s.glyph, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.8)' }], anim.popMs, () => s.el.remove());
  }

  private pos(x: number, y: number): string {
    return `translate(${x * 100}%, ${y * 100}%)`;
  }

  /** Drops every sprite at once (battle over / new run); finished animations leave nothing behind. */
  clear(): void {
    this.sprites.clear();
    if (this.el.childElementCount) this.el.replaceChildren();
  }
}
