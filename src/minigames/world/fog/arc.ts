// A soft light at the edge of the picture: from this side somebody called.

const SHOW_S = 1.2;

export class SideArc {
  private readonly el: HTMLElement | undefined;
  private left = 0;
  private long = SHOW_S;
  /** The last side shown. */
  angle = 0;

  constructor() {
    // Unit tests have no page.
    if (typeof document === 'undefined') return;
    const el = (this.el = document.createElement('div'));
    el.dataset.testid = 'fog-arc';
    el.setAttribute('aria-hidden', 'true');
    const hole =
      'radial-gradient(ellipse 50% 50% at center, #0000 74%, #000 99%, #000 100%)';
    Object.assign(el.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '1',
      pointerEvents: 'none',
      opacity: '0',
      maskImage: hole,
    });
    document.body.append(el);
  }
  /** `angle` from where one looks, positive to the right. */
  show(angle: number, color = '255, 178, 92', seconds = SHOW_S) {
    this.left = this.long = seconds;
    this.angle = angle;
    if (!this.el) return;
    this.el.dataset.angle = angle.toFixed(2);
    // The picture is wide: its corners lie nearer to the side than on a circle.
    const w = window.innerWidth || 1,
      h = window.innerHeight || 1;
    const on = Math.atan2(Math.sin(angle) * w, Math.cos(angle) * h);
    this.el.style.background = `conic-gradient(from ${(on - 0.62).toFixed(3)}rad, rgba(${color}, 0), rgba(${color}, 0.85) 0.62rad, rgba(${color}, 0) 1.24rad)`;
  }
  get on() {
    return this.left > 0;
  }
  update(dt: number) {
    if (this.left <= 0) return;
    this.left = Math.max(0, this.left - dt);
    if (!this.el) return;
    const t = 1 - this.left / this.long;
    this.el.style.opacity = (
      Math.min(1, t * 7) * Math.min(1, (1 - t) * 2.2)
    ).toFixed(3);
  }
  dispose() {
    this.el?.remove();
  }
}
