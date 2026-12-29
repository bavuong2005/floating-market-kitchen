// The HUD and WebGL scene use the same clock. No timers survive a page
// change, a pause, or a switch to reduced motion.
export function createUiMotion(ctx, state) {
  const levels = new Map();
  let previous, lastPage, lastModal, pageStart, modalStart, dt = 0;
  const still = () => state.reducedMotion || state.highContrast;

  function begin(page, modal) {
    const now = state.gameTime;
    dt = Math.max(0,Math.min(.05,now-previous || 0));
    const reset = previous === undefined || previous > now;
    if (reset || page !== lastPage) {
      levels.clear();
      pageStart = reset ? -1 : now;
    }
    if (reset || modal !== lastModal) modalStart = reset ? -1 : now;
    if (still()) pageStart = modalStart = -1;
    previous = now;
    lastModal = modal;
    lastPage = page;
  }

  // Immediate on press, soft return after release. A quick tap can span
  // less than one animation frame, so give it a short visible hold.
  function lift(id, hover = 1.6, down = 2.3, selected = 0) {
    if (still()) return -selected;
    const over = state.hoverButtonId === id;
    const pressed = (state.pressedButtonId === id && over) ||
      (state.tap?.id === id && state.gameTime >= state.tap.at && state.gameTime-state.tap.at < .065);
    const target = pressed ? down-selected : -Math.max(selected,over ? hover : 0);
    const from = levels.get(id) ?? 0;
    const value = pressed ? target : target + (from-target)*Math.exp(-dt*21);
    if (Math.abs(value) < .01) levels.delete(id);
    else levels.set(id, value);
    return value;
  }

  // Move the visible control and its hit area together. Volume tracks stay
  // put so the position under a held pointer doesn't change while dragging.
  function layer(draw, w, h, modal = false) {
    const start = modal ? modalStart : pageStart;
    const t = Math.min(1, Math.max(0, (state.gameTime-start)/(modal ? .17 : .23)));
    if (still() || t >= 1) return draw(w,h);
    const offset = Math.round((state.audioSettings ? 0 : h < 470 ? 4 : 8) * (1-t)**3);
    ctx.save();
    ctx.globalAlpha *= 1 - (modal ? .43 : .66)*(1-t)**2;
    ctx.translate(0,offset);
    const before = state.buttons, count = before.length;
    draw(w,h);
    ctx.restore();
    if (offset) {
      for (let i = state.buttons === before ? count : 0; i < state.buttons.length; i++) {
        state.buttons[i].y += offset;
      }
    }
  }

  return { begin, lift, layer };
}
