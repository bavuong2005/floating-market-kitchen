(function () {
  "use strict";
  // Snapshot tails overlap. Keep occurrence counts for identical rows in a tail,
  // including multiple rows in one tick, without retaining an entire campaign.
  window.createEventCursor = function () {
    let counts = new Map(), primed = false;
    return {
      reset() { counts.clear(); primed = false; },
      take(events, prime = true) {
        const next = new Map(), fresh = [];
        for (const event of events || []) {
          const key = JSON.stringify([event.day, event.tick, event.name, event.data]);
          const occurrence = (next.get(key) || 0) + 1;
          next.set(key, occurrence);
          if ((!prime || primed) && occurrence > (counts.get(key) || 0)) fresh.push(event);
        }
        counts = next;
        primed = true;
        return fresh;
      }
    };
  };
  window.advanceFeedback = function (particles, floaters, shake, dt) {
    const frames = Math.max(0, Math.min(dt, 0.1)) * 60;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * frames;
      p.y += p.vy * frames;
      p.life -= frames;
      p.alpha = Math.max(0, p.life / p.maxLife);
      if (p.type === "steam") p.size += 0.08 * frames;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.y += f.vy * frames;
      f.life -= frames;
      f.alpha = Math.max(0, f.life / f.maxLife);
      if (f.life <= 0) floaters.splice(i, 1);
    }
    if (Number.isFinite(shake.remaining)) {
      shake.remaining=Math.max(0,shake.remaining-dt);
      if (!shake.remaining) shake.intensity=0;
    }
    shake.intensity *= Math.pow(0.88, frames);
    if (shake.intensity < 0.05) shake.intensity = 0;
    shake.x = (Math.random() - 0.5) * shake.intensity * 2;
    shake.y = (Math.random() - 0.5) * shake.intensity * 2;
  };
}());
