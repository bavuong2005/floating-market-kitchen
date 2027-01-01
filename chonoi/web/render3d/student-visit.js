// Local x/y/z under the floating house. The two outer cross-planks line
// up with the stairs (12.65..14.95), clear of the mooring post at 13.98.
const LANDING_X = 13.66;
const BERTH_Z = 11.94;
const BOAT_Y = -.70;
const ARRIVE = 3.3;
export const STAY = 5.8;
const JOURNEY = 6.2;
const clamp = x => Math.max(0, Math.min(1, x));
const smooth = x => (x = clamp(x), x * x * (3 - 2 * x));
const lerp = (a, b, t) => a + (b - a) * t;
export const angle = radians => Math.atan2(Math.sin(radians), Math.cos(radians));

// Reverse this short path to board the same boat at the end of the shift.
const steps = [[0, -.31, BERTH_Z], [.60, -.31, 11.17], [1.01, -.15, 10.875], [1.42, .01, 10.605]];

// A pupil can stop on either tread, never halfway up a riser. Hysteresis
// prevents shuffling when Vy stands near the interaction boundary.
export function yieldStep(pupil, i, player, dt, fresh) {
  const distance = player ? Math.hypot(LANDING_X + (i ? .75 : -.75) - player.x, 10.605 - player.z) : Infinity;
  pupil.aside = distance < (pupil.aside ? 3.2 : 2.78);
  const goal = Number(pupil.aside);
  const last = pupil.retreat ?? goal;
  const delta = dt / .38;
  pupil.retreat = fresh ? goal : Math.max(last - delta, Math.min(last + delta, goal));
  return pupil.retreat;
}

export function boatPose(t) {
  const u = Math.pow(clamp(1 - t / ARRIVE), 1.45);
  return { x: LANDING_X - 7.3 * u, y: BOAT_Y,
    z: BERTH_Z + 9 * u * u, yaw: Math.atan2(18 * u, 7.3) };
}

export function landingPose(i, t, boat, leaving, player, still = false, retreat) {
  const offset = i ? .75 : -.75;
  const x = LANDING_X + offset;
  const rate = i ? .91 : 1;
  const elapsed = (t - ARRIVE - i * .76) * rate;
  if (elapsed < 0) {
    return { x: boat.x + offset * Math.cos(boat.yaw), y: boat.y + .39,
      z: boat.z - offset * Math.sin(boat.yaw), yaw: boat.yaw + (leaving ? -.6 : 2.54) + i * .83,
      speed: 0, stage: 'aboard' };
  }
  // Vy can reach z=9.55. Step back one tread before the platter (.8 from
  // her pivot) reaches either head. Reduced motion stays on that tread.
  const near = player ? 1 - smooth((Math.hypot(x - player.x, 10.55 - player.z) - 1.52) / 1.32) : 0;
  const limit = 1.42 - .41 * (still ? 1 : retreat ?? Number(near > 0));
  const cursor = Math.min(elapsed, limit);
  const onDock = elapsed >= limit;
  const j = cursor < .60 ? 1 : cursor < 1.01 ? 2 : 3;
  const [end, y, z] = steps[j];
  const [start, ay, az] = steps[j - 1];
  const f = (cursor - start) / (end - start);
  // Clear the gunwale in one hop. On each narrow stair lift the leading
  // foot before advancing past the riser, and plant before the next hop.
  const lift = (j === 1 ? .14 : .023) * 4 * f * (1 - f);
  const height = lerp(ay, y, smooth(f / .43)) + lift;
  const zStep = j === 1 ? f : smooth((f - .28) / .72);
  return { x, y: height, z: lerp(az, z, zStep),
    yaw: leaving ? 0 : Math.PI, near,
    speed: onDock ? 0 : (az - z) / (end - start) * rate, stage: onDock ? 'dock' : 'steps' };
}

function seatedTicket(c, snap) {
  return snap.depth_v4?.tickets?.find(t => t.id === c.ticket_id && t.customer_id === c.id &&
    t.table_id === c.table_id && t.location === 'seated' && t.status === 'pending');
}

function urgent(c, snap) {
  if (c.state !== 'waiting') return false;
  const ticket = seatedTicket(c, snap);
  if (snap.depth_v4 && !ticket) return false;
  const remaining = ticket ? ticket.deadline_tick - snap.phase_tick : c.patience_ticks_left;
  const total = ticket ? ticket.deadline_tick - ticket.arrival_tick : c.patience_max_ticks;
  return remaining > 0 && remaining <= .25 * total;
}

function carrying(snap, customer) {
  const hand = snap.hand;
  if (!hand || customer.state !== 'waiting' || hand.dish_id !== customer.dish_id) return false;
  if (snap.depth_v4) {
    const ticket = seatedTicket(customer, snap);
    if (!ticket) return false;
    if (snap.ruleset_version === 'cho-noi-v4.1' || snap.meta?.depth_v4?.edition === '4.1') {
      const supplied = snap.serve_targets ?? snap.depth_v4.serve_targets;
      if (Array.isArray(supplied)) return supplied.some(target => {
        const id = typeof target === 'string' ? target : target.ticket_id ?? target.id ?? target.ref;
        return id === customer.ticket_id || id === ticket.ref;
      });
      return ticket.dish === hand.dish_id;
    }
    return !!hand.ticket_id && hand.ticket_id === customer.ticket_id;
  }
  return !!hand.order_id && hand.order_id === customer.id;
}

export class StudentVisit {
  constructor(snap) {
    this.day = snap.day ?? 1;
    this.run = snap.run_id;
    this.hz = snap.meta?.tick_hz || 60;
    this.seen = new Set();
    this.leave = Infinity;
    this.time = snap.phase_tick / this.hz;
    this.tick = snap.phase_tick;
    // Do not greet a long-seated friend again on a late resume.
    if (this.time > STAY + 2.5) {
      for (const c of snap.customers || []) {
        if (c.order_tick < this.tick - 2.5 * this.hz) this.seen.add('mai/' + c.id);
        if (urgent(c, snap)) this.seen.add('waiting/' + c.id);
      }
    }
  }

  matches(snap) {
    return this.day === (snap.day ?? 1) && this.run === snap.run_id && this.tick <= snap.phase_tick;
  }

  advance(snap, dt, paused) {
    const now = snap.phase_tick / this.hz;
    const previous = this.time;
    if (!paused) {
      // Smooth the interval between /state polls. A stale connection cannot
      // play out a visit on a wall clock.
      this.time = Math.min(now + .25, Math.max(now, this.time + dt));
      this.tick = snap.phase_tick;
    }
    if (!this.leaving) {
      const deadline = Number.isFinite(snap.time_left_ticks) ? now + snap.time_left_ticks / this.hz - JOURNEY - .35 : Infinity;
      // A walk-up can reopen the list just as the last plate goes out.
      // Wait for the player's decision, but never reverse a departing boat.
      if (!snap.can_close_early || snap.depth_v4?.walkup?.status === 'offered') this.early = null;
      else if (this.early == null) {
        const last = this.dt === undefined ? snap.events?.findLast(e => e.name === 'v4_ticket_settled' && e.day === this.day) : null;
        this.early = Math.max(JOURNEY, (last?.data?.phase_tick ?? snap.phase_tick) / this.hz + 2.8);
      }
      this.leave = Math.min(this.early ?? Infinity, deadline);
    }
    this.dt = Math.min(.1, this.time - previous);
    this.leaving = this.time >= this.leave;
    this.travel = this.leaving ? JOURNEY - (this.time - this.leave) : this.time;
    this.done = this.travel <= 0 && this.leaving;
  }

  served(data, snap) {
    if (!this.matches(snap) || this.leaving || this.time < STAY) return;
    const c = snap.customers?.find(c => c.table_id === data.table_id && c.state === 'eating');
    if (!c || !(data.ticket_id ? c.ticket_id === data.ticket_id : data.order_id && c.id === data.order_id)) return;
    this.cue('served', c, snap.phase_tick / this.hz);
  }

  cue(reason, c, start) {
    const key = reason + '/' + c.id;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    if (reason === 'redirect') this.seen.add('tray/' + c.id);
    this.signal = { reason, id: c.id, table: c.table_id, start };
  }

  notice(snap, tables) {
    const guests = (snap.customers || []).filter(c => tables.get(c.table_id)?.customerId === c.id);
    const signal = this.signal;
    if (signal) {
      const c = guests.find(c => c.id === signal.id && c.table_id === signal.table);
      const valid = c && (signal.reason === 'served' ? c.state === 'eating' :
        signal.reason === 'tray' || signal.reason === 'redirect' ? carrying(snap, c) :
        signal.reason === 'waiting' ? urgent(c, snap) : tables.get(signal.table)?.guestKind === 'guest_girl_mai');
      if (!valid || this.time - signal.start > 2.45) this.signal = null;
    }
    if (this.leaving || this.time < STAY || this.signal?.reason === 'served') return;
    // Never infer an order from a shared dish name, a queued ticket or an
    // unoccupied seat. Both rulesets explicitly identify the right table.
    const hint = snap.depth_v4?.interaction ?? snap.service_action;
    const target = guests.find(c => c.table_id === hint?.target && carrying(snap, c)) || guests.find(c => carrying(snap, c));
    if (target && hint?.kind === 'wrong_table' && hint.target === target.table_id) {
      this.cue('redirect', target, this.time);
    }
    if (this.signal) return;
    const mai = guests.find(c => c.state === 'waiting' && tables.get(c.table_id)?.guestKind === 'guest_girl_mai');
    if (mai) this.cue('mai', mai, this.time);
    if (this.signal) return;
    if (target) this.cue('tray', target, this.time);
    if (this.signal || snap.hand) return;
    const waiting = guests.filter(c => urgent(c, snap) && !this.seen.has('waiting/' + c.id))
      .sort((a, b) => a.patience_ticks_left - b.patience_ticks_left || a.id.localeCompare(b.id));
    if (waiting.length) this.cue('waiting', waiting[0], this.time);
  }

  // Vy can choose to stop at the edge without pressing the service key.
  // Require an approach and a real pause in her steps, measured in sim
  // ticks. A reload on the landing or a stalled poll cannot start a hello.
  stopBy(snap, player) {
    const close = player && Math.abs(player.x - LANDING_X) < 1.28 && player.z > 9.08;
    if (player && !close) this.approached = true;
    if (!close || player.moving || this.time < STAY || this.leaving || this.signal ||
        snap.hand || snap.service_action?.kind || snap.depth_v4?.interaction?.kind) {
      this.stopped = this.hello = null;
      return;
    }
    if (!this.approached || this.met) return;
    this.stopped ??= this.tick;
    if (this.tick - this.stopped >= .62 * this.hz) {
      this.met = true;
      this.hello = { start: this.time, first: Number(player.x > LANDING_X) };
    }
  }

  friendGaze(customer, tableX, tableZ) {
    const cue = this.signal;
    if (cue?.reason !== 'mai' || cue.id !== customer.id || this.leaving) return 0;
    const age = this.time - cue.start;
    const glance = smooth((age - .44) / .35) * (1 - smooth((age - 1.86) / .42));
    return glance * Math.min(.39, Math.atan2(LANDING_X + .75 - tableX, 10.605 - tableZ));
  }

  intent(i, pose, tables, player, glanceUntil = 0) {
    if (pose.stage !== 'dock') return { action: pose.speed ? 'walk' : 'idle', yaw: pose.yaw, reason: pose.stage };
    const peer = i ? -1.21 : 1.08;
    if (this.leaving) {
      // The second arrival turns to board first. Its companion waits a beat.
      const wait = !i && this.travel > 5.55;
      return { reason: 'depart', action: wait ? 'look' : 'turn', yaw: wait ? peer : 0 };
    }
    const cue = this.signal;
    if (cue) {
      const age = this.time - cue.start - (i ? .55 : .1);
      const target = tables.get(cue.table)?.mesh.position;
      if (target && age >= 0 && age < (i ? 1.82 : 1.56) && (cue.reason !== 'waiting' || i === 0)) {
        if (cue.reason === 'redirect' && !i && age < .54 && player) {
          return { reason: 'redirect', action: 'look', yaw: Math.atan2(player.x - pose.x, player.z - pose.z) };
        }
        const react = cue.reason === 'served' || cue.reason === 'mai';
        return { reason: cue.reason, action: react && age > .34 && age < 1.32 ? 'react' : 'look',
          yaw: Math.atan2(target.x - pose.x, target.z - pose.z), age };
      }
    }
    if (this.hello && player && !cue) {
      const age = this.time - this.hello.start - (i === this.hello.first ? 0 : .5);
      if (age >= 0 && age < 1.65) return { reason: 'hello', age,
        action: age > .34 && age < 1.32 ? 'react' : 'look',
        yaw: Math.atan2(player.x - pose.x, player.z - pose.z) };
    }
    if (pose.near > .18 && this.time < glanceUntil) {
      return { reason: 'yield', action: 'look', yaw: Math.atan2(player.x - pose.x, player.z - pose.z) };
    }
    const period = 15 + this.day % 3;
    const elapsed = Math.max(0, this.time - STAY) + (this.day - 1) * 3;
    const beat = elapsed % period;
    const first = Math.floor(elapsed / period) % 2;
    const talk = i === first ? beat > .4 && beat < 2.2 : beat > 2.6 && beat < 4.4;
    if (beat < 5.5) return { reason: 'pair', action: talk ? 'talk' : 'idle', yaw: peer };
    if (beat > 6.8 + i * 2.5 && beat < 9.6 + i * 2.6) return { reason: 'river', action: 'look', yaw: i ? .22 : -.29 };
    return { reason: 'rest', action: 'idle', yaw: peer * .58 };
  }
}
