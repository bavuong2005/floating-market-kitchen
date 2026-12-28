(function () {
  "use strict";
  window.GameLayout = {
    scene(w, h) { return { x: 12, y: 72, w: w - 24, h: h - 136 }; },
    button(x, y, w, h) {
      const height = Math.max(36, h);
      return { x: Math.round(x), y: Math.round(y), w: Math.max(36, Math.round(w)), h: height };
    },
    bubble(x, y, width, bounds, occupied, { height = 36, spread = 1 } = {}) {
      const w = Math.min(width, bounds.w);
      const h = height;
      if (w <= 0 || h > bounds.h) return null;
      const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
      const dx = Math.min(w * 0.7, 72) * spread, dy = h + 8;
      const offsets = [[0, 0], [-dx, 0], [dx, 0], [0, -dy], [-dx, -dy], [dx, -dy],
        [0, dy], [-dx, dy], [dx, dy], [0, -2 * dy], [0, 2 * dy]];
      const candidates = offsets.map(([ox, oy]) => ({
        x: clamp(x - w / 2 + ox, bounds.x, bounds.x + bounds.w - w),
        y: clamp(y - h / 2 + oy, bounds.y, bounds.y + bounds.h - h), w, h,
      }));
      const free = candidates.find(a => occupied.every(b =>
        a.x + a.w + 8 <= b.x || b.x + b.w + 8 <= a.x || a.y + a.h + 4 <= b.y || b.y + b.h + 4 <= a.y));
      if (free) { occupied.push(free); return free; }
      return null;
    }
  };
}());
