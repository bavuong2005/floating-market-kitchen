import * as THREE from '../vendor/three.module.min.js';
import { PUPILS, StudentCast } from './student-cast.js';
import { STAY, angle, boatPose, landingPose, StudentVisit, yieldStep } from './student-visit.js';

// This is a visit to the landing. Nothing in the party occupies a table,
// enters guestPool or owns an order. The restaurant drives the only update.
export class StudentGroup {
  constructor(scene, scale, mode = new URLSearchParams(globalThis.location?.search).get('students')) {
    this.scene = scene;
    this.scale = scale;
    this.enabled = mode !== '0';
    this.cast = new StudentCast();
    this.pupils = [];
    this.dock = new THREE.Group();
    this.dock.name = 'after-school';
  }

  get ready() { return this.cast.ready; }

  board() {
    this.boat ??= this.scene.registry.create('boat');
    this.dock.add(this.boat);
    const kinds = Object.keys(PUPILS);
    for (let i = 0; i < 2; i++) {
      const id = 'student/' + this.visit.run + '/' + this.visit.day + '/' + i;
      const actor = this.cast.take(id, kinds[(this.visit.day + i) % 2]);
      actor.root.scale.setScalar(this.scale * PUPILS[actor.kind]);
      const feet = new THREE.Group();
      const shadow = this.scene._addContactAO(feet, .66, .20);
      feet.add(actor.root);
      this.dock.add(feet);
      const offset = i * 2.37 + this.visit.day * .75;
      this.pupils.push({ actor, feet, shadow, offset, phase: offset % 1, state: {} });
    }
    this.scene.houseRoot.add(this.dock);
  }

  friendGaze(customer, x, z) {
    return this.visit?.friendGaze(customer, x, z) || 0;
  }

  served(data, snap) {
    this.visit?.served(data, snap);
  }

  update(snap, dt, { paused, reducedMotion, showcase }) {
    if (!this.enabled) return;
    if (showcase || snap?.phase !== 'quan' || snap.finished || !Number.isFinite(snap.phase_tick)) {
      if (this.visit) this.clear();
      return;
    }
    // V4 already calls this scene "quan" at the landing decision. Its empty
    // ticket list allows early closing until the player commits the menu.
    // Preload here, but start the visit only with the actual service clock.
    if (snap.started === false || snap.depth_v4?.gate) {
      if (this.visit) this.clear();
      this.cast.load();
      return;
    }
    if (!this.visit?.matches(snap)) {
      this.clear();
      this.visit = new StudentVisit(snap);
    }
    const visit = this.visit;
    paused ||= snap.paused;
    visit.advance(snap, dt, paused);
    if (visit.done) {
      if (this.pupils.length) this.returnGroup();
      return;
    }
    if (!this.cast.ready) this.cast.load();
    if (!this.cast.loaded) return;
    const still = !!reducedMotion;
    if (still && (visit.time < STAY || visit.leaving)) {
      if (this.pupils.length) this.returnGroup();
      return;
    }
    const fresh = !this.pupils.length;
    if (fresh) this.board();
    if (paused && !fresh && still === this.still) {
      for (const { state, actor } of this.pupils) {
        if (!state.paused) {
          state.paused = true;
          state.dt = 0;
          actor.rig?.update(state);
        }
      }
      return;
    }
    const initializePose = fresh || still !== this.still;
    this.still = still;
    if (!paused && (snap !== this.lastSnap || visit.tick !== this.lastTick || visit.time >= this.nextNotice)) {
      visit.notice(snap, this.scene.tableEntries);
      this.lastSnap = snap;
      this.lastTick = visit.tick;
      this.nextNotice = visit.time + .15;
    }
    // Reduced motion has one planted pose for the whole visit. Only the
    // transition into this state (or a resume) needs an adapter update.
    if (still && !initializePose && !this.pupils[0].state.paused) return;
    const boat = boatPose(visit.travel);
    this.boat.position.set(boat.x, boat.y, boat.z);
    this.boat.rotation.y = boat.yaw;
    const vy = this.scene.playerState;
    const player = vy.initialized && { x: vy.x, z: this.scene.boundsZ - vy.z, moving: vy.moving };
    if (!paused) visit.stopBy(snap, still ? null : player);
    for (const [i, pupil] of this.pupils.entries()) {
      const wasAside = pupil.aside;
      const retreat = yieldStep(pupil, i, player, visit.dt, fresh);
      const pose = landingPose(i, visit.travel, boat, visit.leaving, player, still, retreat);
      if (pupil.aside && (!wasAside || pupil.stage !== 'dock') && pose.stage === 'dock') {
        pupil.glanceUntil = visit.time + 1.2 + i * .32;
      }
      if (!still && pose.stage === 'dock' && retreat > 0 && retreat < 1) pose.speed = .7;
      const intent = visit.intent(i, pose, this.scene.tableEntries, player, pupil.glanceUntil);
      const { actor, feet, offset, state } = pupil;
      const root = actor.root;
      const time = visit.time;
      const gap = angle(intent.yaw - root.rotation.y);
      const turn = 5.4 * visit.dt;
      if (fresh || still) root.rotation.y = still ? (i ? -.77 : .66) : intent.yaw;
      else if (!paused) root.rotation.y += THREE.MathUtils.clamp(gap * (1 - Math.exp(-8 * visit.dt)), -turn, turn);
      const cadence = pose.speed ? Math.min(2.45, pose.speed / .49) : .49 + i * .07;
      const phase = pupil.phase = (pupil.phase + visit.dt * cadence) % 1;
      const blinkAt = (time + offset) % (3.39 + i * .69);
      const turning = intent.action === 'idle' && Math.abs(gap) > .45 && !fresh;
      const action = still ? 'idle' : pose.speed ? 'walk' : turning ? 'turn' : intent.action;
      Object.assign(state, { dt: visit.dt, time: time + offset, action, speed: still ? 0 : pose.speed,
        lookYaw: still ? 0 : THREE.MathUtils.clamp(angle(intent.yaw - root.rotation.y), -.45, .45),
        blink: still ? 0 : Math.max(0, 1 - Math.abs(blinkAt - .09) / .09), phase,
        reducedMotion: !!still, paused: !!paused });
      pupil.reason = still ? 'rest' : intent.reason;
      pupil.stage = pose.stage;
      feet.position.set(pose.x, pose.y, pose.z);
      pupil.shadow.visible = pose.stage === 'dock' && !pose.speed;
      if (actor.rig) {
        // Initialize the pose even when loading into a paused checkpoint.
        if (initializePose && paused) actor.rig.update({ ...state, paused: false, dt: 0 });
        actor.rig.update(state);
      } else this.rootMotion(root, state, intent.age);
    }
  }

  // Static mesh-v1 only. Keep the pivot at the soles and avoid a fake blink.
  rootMotion(root, state, age) {
    const wave = Math.sin(state.phase * Math.PI * 2);
    const walk = state.action === 'walk';
    const bow = state.action === 'react' ? Math.sin((age - .34) * Math.PI / .98) : 0;
    const nod = state.action === 'talk' ? Math.abs(wave) * .044 : 0;
    root.rotation.order = 'YXZ';
    root.rotation.x = state.reducedMotion ? 0 : .095 * bow + nod + (walk ? .032 : 0);
    root.rotation.z = state.reducedMotion ? 0 : wave * (walk ? .029 : .009);
    // Allow for the measured half-depth and half-width of the soles as
    // the unrigged body tilts. Keep the lowest shoe on its tread.
    const tilt = .068 * Math.abs(root.rotation.x) + .12 * Math.abs(root.rotation.z);
    root.position.y = tilt + (walk ? .027 * Math.abs(wave) : 0);
  }

  returnGroup() {
    this.dock.removeFromParent();
    this.dock.clear();
    for (const { actor } of this.pupils) this.cast.release(actor);
    this.pupils.length = 0;
  }

  clear() {
    this.returnGroup();
    this.visit = null;
    this.lastSnap = null;
  }

  dispose() {
    this.clear();
    this.cast.dispose();
    this.boat = null;
  }
}
