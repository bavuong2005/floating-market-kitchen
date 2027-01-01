import * as THREE from '../vendor/three.module.min.js';
import { reachTray, reachSpoon, followSpoon } from './character-contact.js';
import { makeSpoon } from './character-details.js';
import { beginRigPose, finishRigPose, socketInBody } from './character-rig.js';

// Animation runs on the scene clock. A visit or a scene can be paused without
// advancing a gesture, and a snapshot never changes a gameplay position.
const { sin, cos, PI } = Math;
const clamp = THREE.MathUtils.clamp;
const mix = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;
const damp = THREE.MathUtils.damp;
const TAU = 2 * PI;

function pulse(t, start, peak, hold, end) {
  return smooth(t, start, peak) * (1 - smooth(t, hold, end));
}

function face(p, time, reduced, { talk = 0, smile = 0, worry = 0, close = 0 } = {}) {
  if (!p.expression) return;
  const phase = (time + .21 * sin(1.08 * time)) % 4.29;
  const blink = reduced ? 0 : pulse(phase, 2.62, 2.69, 2.724, 2.84);
  p.expression.set(Math.max(close, blink), talk, smile, worry);
}

// Broad, connected fingers are grouped into two flexion joints. Preserve
// the open thumb for a readable silhouette on the wave and sculling stroke.
function curl(p, left, right) {
  if (p.rig) return; // All thirty joints belong to the anatomical hand controller.
  if (!p.fingersL) return;
  p.fingersL.rotation.z = 1.19*left;
  p.tipsL.rotation.z = .96*left;
  p.fingersR.rotation.z = -1.19*right;
  p.tipsR.rotation.z = -.96*right;
}

function idleArms(p, t, amount) {
  const breath = amount * sin(2.17 * t);
  p.leftArm.rotation.set(-.085 + breath*.026, .085, .525 + breath*.022);
  p.rightArm.rotation.set(-.054 + breath*.038, -.08, -.52 - breath*.014);
  p.forearmL.rotation.set(-.19, 0, .04);
  p.forearmR.rotation.set(-.16, 0, -.04);
  p.handL.rotation.set(.075, 0, -.06);
  p.handR.rotation.set(.066, 0, .06);
}

function hair(p, t, amount, turn) {
  if (!p.hairL) return;
  // Opposing twists on the two braids, slightly delayed relative to the neck.
  p.hairL.rotation.set(.065*amount*sin(t*2.3-.5), 0, .079*amount*sin(t*2.01) + .21*turn);
  p.hairR.rotation.set(.063*amount*sin(t*2.3-.9), 0, -.068*amount*sin(t*2.01-.28) + .21*turn);
}

function greet(p, lift, handSwing, alsoLeft) {
  // Raise the upper arm before flexing the wrist. Keep the elbow below the
  // shoulder and away from the cheek even at the closest point of the wave.
  p.rightArm.rotation.set(-.08-.38*lift, -.18*lift, -.52+1.19*lift);
  p.forearmR.rotation.set(-.18-.20*lift, -.18*lift, -.04 + lift*(1.23 + .125*handSwing));
  p.handR.rotation.set(.20*lift, -.34*lift, lift*(.31 + .38*handSwing));
  if (p.assetId === 'ut_vy_quan' || p.assetId === 'ut_vy_river') {
    // Anatomical left (legacy R): roll along the rest forearm, keeping the
    // wrist joint in place. Compose rotations in their own local frames.
    // This presents the palm in character space; it never follows the camera.
    p.forearmR.quaternion.multiply(waveRoll.setFromAxisAngle(
      waveForearmAxis.copy(p.handR.position).normalize(), -1.4*lift));
    waveParent.copy(p.rightArm.quaternion).multiply(p.forearmR.quaternion).invert();
    waveTarget.setFromAxisAngle(waveForward, .18*handSwing).multiply(p.rig
      ? waveSocketRest.copy(p.rig.sockets['palm.L'].quaternion).invert() : waveRestInverse);
    waveParent.multiply(waveTarget);
    p.handR.quaternion.slerp(waveParent, lift);
  }
  if (alsoLeft) {
    p.leftArm.rotation.set(-.08-.36*alsoLeft, .18*alsoLeft, .52-1.15*alsoLeft);
    p.forearmL.rotation.set(-.18-.27*alsoLeft, .18*alsoLeft, .04-alsoLeft*(1.21-.1*handSwing));
    p.handL.rotation.set(.20*alsoLeft, .34*alsoLeft, -alsoLeft*(.32-.34*handSwing));
  }
}
const waveForearmAxis = new THREE.Vector3();
const waveRoll = new THREE.Quaternion();
const waveParent = new THREE.Quaternion(), waveTarget = new THREE.Quaternion();
const waveSocketRest = new THREE.Quaternion();
const waveForward = new THREE.Vector3(0, 0, 1);
// Two signed palm patches (25716/25822) in ut_vy.glb; not a wrist PCA.
// Calibration, raw triangle and palm/back views accompany the 007 handoff.
const wavePalm = new THREE.Vector3(-.1125446830368933, -.9936445873936793, -.0020318128285815307)
  .add(new THREE.Vector3(-.61647474788706, -.7852265378997426, -.05812202160601012)).normalize();
const waveDigits = new THREE.Vector3(.041, -.048, 0).normalize();
waveDigits.addScaledVector(wavePalm, -waveDigits.dot(wavePalm)).normalize();
const waveAcross = new THREE.Vector3().crossVectors(waveDigits, wavePalm).normalize();
const waveRestInverse = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(waveAcross, waveDigits, wavePalm)).invert();

// The portrait and the full body use the same clock, including during a blink.
function evaluateDock(p, time, reduced, { elder = false, greeting = false, speaking = false,
    listening = false, expression = 'neutral', look = 0, pitch = 0, offset = 0, child = false, transition = true } = {}) {
  if (transition) changeGesture(p, greeting ? 'wave' : speaking ? 'talk' : listening ? 'listen' : 'idle', time, reduced);
  const t = reduced ? 0 : time + offset + (elder ? 1.42 : 0);
  const movement = reduced ? 0 : 1;
  const breath = movement * sin(t * (elder ? 1.65 : 2.12));
  const lean = movement * sin(1.37*t + .4);
  const cheerful = expression === 'happy' || greeting;
  const worried = expression === 'worried';
  const talk = speaking && !reduced ? .12 + .81 * (.5 + .5*sin(t*19 + sin(8.2*t))) * (.77+.23*sin(t*4.9)) : 0;
  // Mai's second hand trails the first, Lan rocks onto one hip. Older
  // characters use a small wrist wave and a bow instead of a fast swing.
  const lan = p.assetId === 'guest_young_woman';
  const uncle = p.assetId === 'guest_man';
  const tempo = elder ? .73 : uncle ? .83 : child ? 1.21 : lan ? 1.08 : 1;
  const cycle = (time*tempo + offset + 1.15) % 5.93;
  const lift = greeting ? (reduced ? .92 : pulse(cycle,.32,.91,2.83,3.54)) : 0;
  const alsoLeft = child && greeting ? (reduced ? .93 : pulse(cycle,.48,1.12,2.77,3.28)) : 0;
  const bow = greeting && !reduced ? pulse(cycle,.32,.72,.81,1.38) * (elder || uncle ? .13 : .058) : 0;
  const nod = movement * (speaking ? .039*sin(6.1*t) : listening ? .053*sin(3.23*t) : 0);
  const weight = .022*lean + (child ? .018*lean : lan ? .051 : .034)*lift;
  p.hips.position.y = p.heightAtRest + .0023*breath;
  p.hips.rotation.set(0, .017*lean, weight);
  p.bodyPivot.rotation.set(.014*breath + (elder ? .045 : 0) + bow, -.035*lean, -.49*weight);
  p.head.rotation.set(pitch + nod + .023*breath + (worried ? .068 : 0) - (elder ? .045 : 0),
    look + .061*lean, -(lan ? .14 : .06)*lift - .032*lean - (listening ? .05 : 0));
  p.leftLeg.rotation.set(0, -.07, -weight, 'XYZ');
  p.rightLeg.rotation.set(0, .085, -weight, 'XYZ');
  p.shinL.rotation.x = p.shinR.rotation.x = 0;
  p.footL.rotation.x = p.footR.rotation.x = 0;
  if (p.apronFront) p.apronFront.rotation.x = p.apronBack.rotation.x = 0;
  idleArms(p, t, movement);
  curl(p,(.22+.035*breath)*(1-alsoLeft), (.21+.035*breath)*(1-lift));
  if (greeting) {
    greet(p, lift, movement*sin(7.91*t*tempo)*(elder ? .66 : 1), alsoLeft);
    if (lan || uncle) {
      p.leftArm.rotation.x -= .26*lift;
      p.forearmL.rotation.set(-.19-.55*lift, .11*lift, .04+.21*lift);
    }
  } else if (elder || speaking) {
    const gesture = elder ? .73 : .5;
    p.rightArm.rotation.x -= gesture * .36;
    p.forearmR.rotation.set(-gesture * (.66 + .09*breath), -.06, -.19*gesture);
    p.handR.rotation.set(.085, -.25, .04*lean);
  }
  hair(p, t, movement * (child ? 1 : .48), .14*lean);
  face(p, t, reduced, { talk, smile: cheerful ? .91 : .23, worry: worried ? 1 : 0 });
  if (transition) blendGesture(p, time, .235);
}

// Follow both palms in body space so the plate stays in contact throughout
// pickup. Cancel the hips and chest roll instead of tilting a bowl of soup.
const leftPalm = new THREE.Vector3(), rightPalm = new THREE.Vector3();
function palm(v, hand, forearm, arm, sign) {
  v.set(sign*.042, -.039, .012);
  v.applyQuaternion(hand.quaternion).add(hand.position);
  v.applyQuaternion(forearm.quaternion).add(forearm.position);
  return v.applyQuaternion(arm.quaternion).add(arm.position);
}

function supportTray(p) {
  if (p.rig) {
    socketInBody(p, 'support.R', leftPalm);socketInBody(p, 'support.L', rightPalm);
    p.handAnchor.position.lerpVectors(leftPalm,rightPalm,.5);
    p.handAnchor.parent.getWorldQuaternion(p.handAnchor.quaternion).invert();
    return;
  }
  palm(leftPalm, p.handL, p.forearmL, p.leftArm, -1);
  palm(rightPalm, p.handR, p.forearmR, p.rightArm, 1);
  p.handAnchor.position.lerpVectors(leftPalm, rightPalm, .5);
  p.handAnchor.position.y += .005;
  p.handAnchor.position.z += .032;
  p.handAnchor.quaternion.multiplyQuaternions(p.hips.quaternion, p.bodyPivot.quaternion).invert();
}

// All seven rigs have the same normalized leg lengths. The stance foot traces
// a nearly linear path under the body. Only the returning foot clears the deck.
const thighLength = .132, shinLength = .095;
function planFoot(target, phase, amount, roll, side, jog) {
  const swing = Math.max(0, -sin(phase));
  const c = cos(phase);
  const pitch = amount * (.315*smooth(-c,.07,1) - .136*smooth(c,.27,1) + (.24+.21*jog)*swing*swing);
  // Account for the sole rotating about the toe or heel on contact.
  const sole = .065*cos(pitch) + (pitch > 0 ? .078 : -.051)*sin(pitch);
  target.pitch = pitch;
  // At full restaurant speed the shorter support phase becomes a jog.
  // Lift both feet around extension, then settle onto the leading sandal.
  const airborne = .053*jog*smooth(Math.abs(c),.68,1);
  target.z = amount * (mix(.108,.148,jog)*c + mix(.011,-.006,jog)*cos(3*phase));
  target.y = sole + airborne + (.054+.009*jog)*amount*swing*swing - side*.07*sin(roll);
  return target.y + Math.sqrt((thighLength+shinLength)**2-target.z**2);
}

function plantFoot(thigh, shin, foot, target, hips, roll) {
  const dy = hips-target.y;
  const bend = Math.acos(clamp((dy*dy + target.z**2 - thighLength**2 - shinLength**2) /
    (2*thighLength*shinLength), -1, 1));
  const angle = Math.atan2(-target.z,dy) - Math.atan2(shinLength*sin(bend),thighLength+shinLength*cos(bend));
  thigh.rotation.set(angle,0,-roll,'ZXY');
  shin.rotation.x = bend;
  foot.rotation.x = target.pitch-angle-bend;
}

function evaluateService(p, time, dt, speed, carrying, action, reduced) {
  const m = p.motion ??= { speed: 0, carry: Number(carrying), stride: 0 };
  m.speed = damp(m.speed, clamp(speed, 0, 6), 15, dt);
  m.carry = reduced ? Number(carrying) : damp(m.carry, Number(carrying), carrying ? 17 : 12, dt);
  const run = reduced ? 0 : smooth(m.speed, .07, 2.22);
  const jog = reduced ? 0 : smooth(m.speed, 2.46, 3.86);
  // Smooth the snapshot velocity before sampling the cycle, including stops.
  if (!reduced) m.stride = (m.stride + dt * Math.min(16.7, m.speed*5.1/(1+.1*m.speed))) % TAU;
  const stride = m.stride, t = reduced ? 0 : time;
  const breath = reduced ? 0 : sin(t*2.29);
  const swing = cos(stride)*run, shift = sin(stride)*run;
  const elapsed = action && !reduced ? time - action.at : 2;
  const reach = action?.releasing ? pulse(elapsed, 0, .155, .22, .53) : pulse(elapsed, 0, .125, .18, .44);
  const extend = action?.releasing ? reach : 0;
  const offer = action?.kind === 'served' ? pulse(elapsed,.15,.38,.62,.98) : 0;
  const wipe = action?.kind === 'table_cleaned' ? reach*sin(23*elapsed) : 0;
  const flip = action?.kind === 'fish_turned' ? reach*sin(15*(elapsed-.07)) : 0;
  const ladle = action?.kind === 'cook_started' ? reach : 0;
  const serve = action?.releasing ? Math.max(m.carry, 1-smooth(elapsed,.22,.56)) : m.carry + (1-m.carry)*reach;
  // Lift at mid-stance, compress on contact. The body's counterturn keeps the
  // head and the meal stable as the weight transfers between the two feet.
  const roll = .041*shift;
  const left = m.left ??= {}, right = m.right ??= {};
  const a = planFoot(left,stride,run,roll,-1,jog), b = planFoot(right,stride+PI,run,roll,1,jog);
  const transfer = 1-smooth(Math.abs(a-b),0,.015);
  const ceiling = Math.min(a,b) - .002*transfer*run;
  p.hips.position.y = ceiling - (.0045+.007*jog)*run - .013*reach;
  p.hips.rotation.set(0, .10*swing, roll);
  p.bodyPivot.rotation.set((.103*run+.052*jog)*(1-.8*serve) + .12*reach + .16*extend + .016*breath,
    -.19*swing + .09*wipe + .13*ladle, -.069*shift);
  p.head.rotation.set(-.19-.068*run-.035*jog + .031*breath + .044*reach - .13*extend + .17*offer,
    .08*swing+.035*breath, .019*shift-.056*offer);
  plantFoot(p.leftLeg, p.shinL, p.footL, left, p.hips.position.y, roll);
  plantFoot(p.rightLeg, p.shinR, p.footR, right, p.hips.position.y, roll);
  if (p.apronFront) {
    const forward = Math.min(p.leftLeg.rotation.x, p.rightLeg.rotation.x);
    const rear = Math.max(p.leftLeg.rotation.x, p.rightLeg.rotation.x);
    p.apronFront.rotation.x = forward*.84;
    p.apronBack.rotation.x = rear*.89;
  }
  p.leftArm.rotation.set(mix(-.066+.49*swing, -.85-.15*reach-.43*extend, serve), .028, .51+.065*serve+.02*breath);
  p.rightArm.rotation.set(mix(-.066-.49*swing, -.85-.18*reach-.4*extend, serve), -.028-.39*wipe, -.51-.065*serve-.02*breath);
  p.forearmL.rotation.set(mix(-.16-.32*run-.12*shift, -.74+.28*extend, serve), 0, -.026*serve);
  p.forearmR.rotation.set(mix(-.16-.32*run+.12*shift, -.74+.28*extend, serve) - .37*flip,
    .32*ladle*sin(15*elapsed), .026*serve + .17*wipe);
  p.handL.rotation.set(.11*serve, .15*serve, .13*serve);
  p.handR.rotation.set(.11*serve-.44*flip, -.15*serve, -.13*serve+.29*ladle+.56*flip);
  curl(p,.24+.15*run-.09*serve,.24+.15*run-.09*serve);
  if (p.rig) {
    const loose = 1 - smooth(serve,.72,1);
    p.leftArm.rotation.z -= .305*loose;
    p.rightArm.rotation.z += .305*loose;
  }
  if (carrying || extend > 0 || (p.rig && serve > .001 && action?.releasing)) {
    if (p.rig) {
      p.head.rotation.x -= .17*serve;
      const drop = action?.releasing ? .032*smooth(elapsed,.09,.195)
        : action?.receiving ? .022*(1-smooth(elapsed,.20,.37)) : 0;
      reachTray(p,action?.receiving && elapsed < .28 ? smooth(elapsed,0,.245) : smooth(serve,.0,.95),extend,Math.max(reach,.34),drop);
      p.rig.afterPose = () => supportTray(p);
    } else supportTray(p);
    // Start the dish outside the apron and reveal it while the arms come up.
    if (!p.rig) p.handAnchor.position.z = Math.max(.20, p.handAnchor.position.z);
    // A plate coming directly from a counter or stove keeps its full size.
    const receiving = action?.receiving && elapsed < .38;
    p.handAnchor.visible = receiving || m.carry > .34;
    const size = receiving ? 1 : .05+.95*smooth(m.carry,.32,.85);
    p.handAnchor.scale.setScalar(size*(p.rig?.schema===2 ? .73 : 1));
  }
  face(p, t, reduced, { smile: .25 + .7*Math.max(reach,offer), talk: .37*reach+.35*offer });
}

// Two-bone IK in the local frame of the chest. Preserve the rest lengths of
// the sleeve and forearm. The pole keeps the elbow outside the torso as the
// diner reaches across the table. Scratch vectors are reused between diners.
const rest = new THREE.Vector3(), lower = new THREE.Vector3(), pole = new THREE.Vector3();
const axis = new THREE.Vector3(), elbow = new THREE.Vector3(), inverse = new THREE.Quaternion();
const tip = new THREE.Vector3(), handle = new THREE.Vector3(), reachTo = new THREE.Vector3();
const upper = new THREE.Vector3();
const gripPoint = new THREE.Vector3(.012,-.043,.006);
const startArm = new THREE.Quaternion(), startElbow = new THREE.Quaternion();

function reachPalm(p, target, amount, side = 1) {
  const arm = side === 1 ? p.rightArm : p.leftArm;
  const forearm = side === 1 ? p.forearmR : p.forearmL;
  const hand = side === 1 ? p.handR : p.handL;
  startArm.copy(arm.quaternion); startElbow.copy(forearm.quaternion);
  lower.set(side*gripPoint.x,gripPoint.y,gripPoint.z);
  lower.applyQuaternion(hand.quaternion).add(hand.position);
  const a = forearm.position.length(), b = lower.length();
  axis.subVectors(target,arm.position);
  const d = clamp(axis.length(), Math.abs(a-b)+.001, a+b-.001);
  axis.normalize();
  pole.set(.76*side,-1,-.36);
  pole.addScaledVector(axis,-axis.dot(pole)).normalize();
  const along = (a*a - b*b + d*d) / (2*d);
  elbow.copy(axis).multiplyScalar(along).addScaledVector(pole, Math.sqrt(Math.max(0,a*a-along*along)));
  arm.quaternion.setFromUnitVectors(rest.copy(forearm.position).normalize(),upper.copy(elbow).normalize());
  inverse.copy(arm.quaternion).invert();
  axis.multiplyScalar(d).sub(elbow).normalize().applyQuaternion(inverse);
  forearm.quaternion.setFromUnitVectors(lower.normalize(),axis);
  arm.quaternion.slerp(startArm,1-amount);
  forearm.quaternion.slerp(startElbow,1-amount);
}

function feed(p, amount, bite, beat, child) {
  if (amount < .001 || !p.lips) {
    if (p.spoon) p.spoon.grip.visible = false;
    return;
  }
  const { grip, cup, food } = p.spoon ??= makeSpoon(p.bodyPivot,!!p.rig);
  const arch = 4*bite*(1-bite);
  // Sample the mouth after the head nod. At the other end of the trajectory,
  // the table height and the rim of the dish determine where to scoop.
  tip.copy(p.lips); tip.y -= .018; tip.z += .023;
  tip.applyQuaternion(p.head.quaternion).add(p.head.position);
  reachTo.set(.042+.022*cos(beat*2), (p.foodY ?? .058)+.009*cos(beat*2), child ? .353 : .339);
  if (p.rig) {
    reachTo.x += .034;
    reachTo.z = .312;
  }
  reachTo.applyQuaternion(inverse.copy(p.bodyPivot.quaternion).invert());
  tip.lerpVectors(reachTo,tip,bite);
  tip.y += .039*arch;
  tip.z += .016*arch;
  if (p.rig) {
    reachSpoon(p,tip,bite,cup.position.z,smooth(amount,0,.91));
    p.rig.afterPose = () => followSpoon(p);
  } else {
    axis.set(-.52-.31*bite,-.29+.79*bite,.8-1.01*bite).normalize();
    handle.copy(tip).addScaledVector(axis,-cup.position.z);
    p.handR.rotation.set(-.13*amount,.09*amount,.37*bite);
    reachPalm(p,handle,amount);
    // Keep the shaft inside the palm even at the limit of the arm's reach.
    grip.position.copy(gripPoint).applyQuaternion(p.handR.quaternion).add(p.handR.position)
      .applyQuaternion(p.forearmR.quaternion).add(p.forearmR.position)
      .applyQuaternion(p.rightArm.quaternion).add(p.rightArm.position);
    axis.subVectors(tip,grip.position).normalize();
    grip.rotation.set(-Math.asin(clamp(axis.y,-1,1)),Math.atan2(axis.x,axis.z),0,'YXZ');
    cup.rotation.x = -grip.rotation.x + .14*bite;
  }
  grip.visible = amount > .22;
  grip.scale.setScalar(p.rig ? 1 : smooth(amount,.22,.82));
  const portion = 1-smooth(beat,1.08,1.27) + smooth(beat,2.83,3.12);
  food.visible = portion > .01;
  food.scale.setScalar(portion);
}

function evaluateDining(p, time, dt, child, eating, impatient, reduced, offset, gaze = 0, thanks = Infinity) {
  const m = p.motion ??= { eat: Number(eating), worry: Number(impatient), gaze: 0 };
  m.gaze = reduced ? 0 : damp(m.gaze, gaze, 5, dt);
  m.eat = reduced ? Number(eating) : damp(m.eat, Number(eating), 8, dt);
  m.worry = reduced ? Number(impatient) : damp(m.worry, Number(impatient), 7, dt);
  const t = reduced ? 0 : time + offset;
  if (!eating) m.firstBite = time;
  const since = m.firstBite === undefined ? t : time-m.firstBite;
  const beat = reduced ? 0 : ((since * (child ? 1.11 : 1)) % 3.12 + 3.12) % 3.12;
  const bite = reduced ? 0 : m.eat * pulse(beat, .32,.97,1.32,2.14);
  const chew = reduced ? 0 : m.eat * pulse(beat, 1.08,1.35,2.35,2.79);
  const open = reduced ? 0 : m.eat * pulse(beat, .79,1.00,1.19,1.4);
  const jiggle = child && !reduced ? sin(t*3.89) : 0;
  const lean = reduced ? 0 : sin(t*1.63);
  // Acknowledge the server before reaching for the spoon. A separate clock
  // keeps this nod out of the subsequent bite cycle and the idle pose.
  const nod = reduced ? 0 : pulse(thanks,0,.21,.25,.51);
  const happy = reduced ? 0 : pulse(thanks,0,.13,.54,.84);
  const turn = (.16*lean + .14*m.worry*sin(6.3*t) + m.gaze)*(1-m.eat);
  p.hips.position.y = p.heightAtRest;
  p.leftLeg.rotation.x = p.rightLeg.rotation.x = -1.29;
  p.shinL.rotation.x = 1.38+.35*jiggle;
  p.shinR.rotation.x = 1.38-.35*jiggle;
  p.footL.rotation.x = -.085-.15*jiggle;
  p.footR.rotation.x = -.085+.15*jiggle;
  p.bodyPivot.rotation.set(.023*lean+.073*m.eat+.066*bite+.08*nod, .034*lean, -.018*jiggle);
  p.head.rotation.set(-.23+.18*m.eat+.09*bite+.032*lean+.026*chew*sin(13*t)+.17*nod,
    turn+.105*bite, -.034*lean+.059*happy);
  p.leftArm.rotation.set(-.79-.065*lean, .04, .48);
  p.forearmL.rotation.set(-.58, 0, .09);
  p.rightArm.rotation.set(-.78, -.08, -.48);
  p.forearmR.rotation.set(-.62, -.055, -.09);
  p.handR.rotation.set(0,0,0);
  curl(p,.29+.045*lean,.32+.66*m.eat);
  feed(p,m.eat,bite,beat,child);
  hair(p, t, reduced ? 0 : .68, turn);
  face(p, t, reduced, { smile: .16+.82*Math.max(happy,.88*m.eat), talk: .47*nod+.88*open+.14*chew*(1+sin(13*t)),
    worry: m.worry, close: reduced ? 0 : Math.max(pulse(thanks,.07,.17,.26,.36),m.eat*pulse(beat,1.23,1.39,1.54,1.74)) });
}

function evaluateSwim(actor, state, time, dt, speed, underwater, reduced) {
  const p = actor.userData.parts;
  const m = p.motion ??= { dive: Number(underwater), speed: 0, phase: 0, turn: state.facingX };
  m.speed = damp(m.speed, clamp(speed,0,6), 9, dt);
  m.dive = damp(m.dive, Number(underwater), 9.5, dt);
  m.turn = damp(m.turn, state.facingX, 10.5, dt);
  if (!reduced) m.phase = (m.phase + dt*(2.05 + m.speed*.93)) % TAU;
  const dive = m.dive, stroke = reduced ? 0 : m.phase;
  const reach = reduced ? 0 : smooth(m.speed, 0, 3.6);
  const amount = reduced ? 0 : .34+.66*reach;
  const pose = state.pose;
  const age = pose && !reduced ? time - pose.at : 5;
  const grab = pose?.kind === 'catch' || pose?.kind === 'miss' ? pulse(age, 0,.09,.15,.4) : 0;
  const flinch = pose?.kind === 'damage' ? pulse(age, 0,.074,.185,.49) : 0;
  const pitch = mix(.095+.14*reach,.92+state.divePitch*.48,dive) + .16*grab-.32*flinch;
  actor.rotation.set(damp(actor.rotation.x, pitch, 13, dt), m.turn*(.79+.34*dive),
    .078*amount*sin(stroke), 'YXZ');
  p.bodyPivot.rotation.set(.052*amount*sin(stroke-.53), .055*amount*cos(stroke), 0);
  p.head.rotation.set(-.064-.65*dive-.08*grab+.036*amount*sin(stroke-.9), -m.turn*(.16+.12*dive), -.033*amount*sin(stroke));
  const kick = amount * (.35+.21*dive) * sin(2*stroke);
  if (p.apronFront) {
    p.apronFront.rotation.x = -.43*Math.abs(kick)-.095;
    p.apronBack.rotation.x = .49*Math.abs(kick);
  }
  p.leftLeg.rotation.x = kick-.08;
  p.rightLeg.rotation.x = -kick-.08;
  p.shinL.rotation.x = .21 + .56*amount*Math.max(0, sin(2*stroke-.93));
  p.shinR.rotation.x = .21 + .56*amount*Math.max(0, -sin(2*stroke-.93));
  p.footL.rotation.x = .37*dive + .18*amount*sin(2*stroke-1.4);
  p.footR.rotation.x = .37*dive - .18*amount*sin(2*stroke-1.4);
  // Scull at the surface and stretch forward under water. The wrists finish
  // the pull after the elbows so the hands describe arcs instead of paddles.
  curl(p,.08+.76*grab,.08+.76*grab);
  const sweep = .5 + .5 * cos(stroke);
  const shoulder = mix(-.31, -1.18-.46*reach, dive) - .72*amount*cos(stroke);
  const pull = .4+.67*amount*(.5+.5*sin(stroke-.28));
  const open = .32 - .65*amount*sin(stroke) + .19*grab;
  const lift = mix(shoulder, -2.38, grab)+.42*flinch;
  p.leftArm.rotation.set(lift,.12,open);
  p.rightArm.rotation.set(lift,-.12,-open);
  p.forearmL.rotation.set(-pull+.18*grab, .28*sweep, .13);
  p.forearmR.rotation.set(-pull+.18*grab, -.28*sweep, -.13);
  p.handL.rotation.set(.32*amount*cos(stroke-.81), .13, .11);
  p.handR.rotation.set(.32*amount*cos(stroke-.81), -.13,-.11);
  face(p, time, reduced, { smile: .18+.68*grab, worry: flinch, close: flinch, talk: .58*flinch });
  return dive;
}

// Capture once when a gesture starts or the speaker changes. Interpolate in
// joint space, including hair and cloth, without blending unrelated actors.
function changeGesture(p, key, time, reduced) {
  if (time < p.blend?.start) p.blend = null;
  const modeChanged = p.reducedMotion !== undefined && p.reducedMotion !== reduced;
  if (key === p.gesture && !modeChanged) return;
  if (p.gesture !== undefined) {
    const bones = p.blendBones ??= [p.hips, p.bodyPivot, p.head, p.leftArm, p.rightArm, p.forearmL,
      p.forearmR, p.handL, p.handR, p.leftLeg, p.rightLeg, p.shinL, p.shinR, p.footL, p.footR,
      p.apronFront, p.apronBack, p.hairL, p.hairR, p.fingersL, p.fingersR, p.tipsL, p.tipsR].filter(Boolean);
    p.blend = { start: time, rotations: bones.map(b => b.quaternion.clone()),
      height: p.hips.position.y, expression: p.expression?.clone() };
    if (p.rig) p.blend.rotations = bones.map(b => (p.rig.frame?.displayed.get(b) ?? b.quaternion).clone());
  }
  p.gesture = key;
  p.reducedMotion = reduced;
}

function blendGesture(p, time, duration, commit = false) {
  if (p.rig && !commit) { p.rig.deferredBlend = duration; return; }
  const from = p.blend;
  if (!from) return;
  const fade = smooth(time-from.start, 0, duration);
  p.blendBones.forEach((bone,i) => {
    // Finger transitions have their own displayed-pose capture and final writer.
    if (!p.rig?.fingerBones.includes(bone)) bone.quaternion.slerp(from.rotations[i], 1-fade);
  });
  p.hips.position.y = mix(from.height,p.hips.position.y,fade);
  if (from.expression) {
    // Never freeze the eyelids midway through an automatic blink.
    const blink = p.expression.x;
    p.expression.lerp(from.expression, 1-smooth(time-from.start,0,duration*.65));
    p.expression.x = blink;
  }
  if (fade === 1) p.blend = null;
}

// A spring from bent knees for Vy, a bigger hop for Mai, and a short
// applause for the rest of the cast. Reuse the dining IK for both hands.
function evaluateCelebrate(p, elapsed, reduced) {
  const child = p.assetId === 'guest_girl_mai';
  const jumps = p.assetId === 'ut_vy_quan' || child;
  const lan = p.assetId === 'guest_young_woman';
  const elder = p.assetId === 'ba_tu' || p.assetId === 'guest_elder';
  const t = reduced ? .84 : elapsed * (elder ? .83 : lan ? 1.12 : 1);
  const delight = pulse(t,.17,.61,1.29,1.98);
  if (!delight) return;
  const tilt = (lan ? .14 : child ? -.115 : -.061)*delight;
  const beat = reduced ? 1 : (.5+.5*cos((t-.71)*16))**2;
  p.head.rotation.z += tilt;
  p.head.rotation.x += (jumps ? -.063 : .084*beat)*delight;
  if (jumps) {
    const length = child ? .41 : .335;
    const liftoff = .59, land = liftoff+length;
    const air = reduced ? 0 : clamp((t-liftoff)/length,0,1);
    // Ballistic flight with a separate compression on landing. Solve the
    // planted sandals first, then tuck the legs only while in the air.
    const flight = 4*air*(1-air);
    const tuck = flight*flight;
    const crouch = pulse(t,.21,.405,.427,liftoff) + .69*pulse(t,land,land+.136,land+.15,land+.36);
    const jump = (child ? .153 : .094)*flight;
    // Keep a little flexion at take-off and landing. A fully extended knee
    // makes even a tiny change in ankle height flip the IK angle rapidly.
    const flex = pulse(t,.17,.36,1.29,1.98);
    const bend = .19*flex + 1.08*crouch;
    const span = Math.sqrt(thighLength**2 + shinLength**2 + 2*thighLength*shinLength*cos(bend));
    p.hips.position.y = mix(p.hips.position.y,p.heightAtRest,flex) + span - thighLength - shinLength + jump;
    p.hips.rotation.z *= 1-delight;
    p.bodyPivot.rotation.x += .23*crouch - .086*flight;
    p.head.rotation.x += .072*crouch;
    const lifted = pulse(t,.42,.735,land+.025,land+.49);
    for (const sign of [-1,1]) {
      const target = sign === -1 ? (p.jumpLeft ??= {}) : (p.jumpRight ??= {});
      target.pitch = .29*tuck;
      target.y = .065+jump+.03*tuck;
      target.z = (sign === 1 ? -.079 : -.043)*tuck;
      const left = sign === -1;
      const thigh = left ? p.leftLeg : p.rightLeg, shin = left ? p.shinL : p.shinR, foot = left ? p.footL : p.footR;
      const yaw = thigh.rotation.y;
      plantFoot(thigh, shin, foot, target, .065+span+jump, p.hips.rotation.z);
      thigh.rotation.y = yaw*(1-flex);
      const arm = left ? p.leftArm : p.rightArm;
      const elbow = left ? p.forearmL : p.forearmR;
      const hand = left ? p.handL : p.handR;
      arm.rotation.x += .34*crouch-.24*lifted;
      arm.rotation.y = mix(arm.rotation.y,-.13*sign,lifted);
      arm.rotation.z += sign*(1.54+.09*sign)*lifted;
      elbow.rotation.x -= .32*crouch+.17*lifted;
      elbow.rotation.z += .47*sign*lifted;
      hand.rotation.z += sign*.22*lifted;
    }
    if (p.apronFront) {
      p.apronFront.rotation.x = .91*Math.min(p.leftLeg.rotation.x,p.rightLeg.rotation.x)-.15*flight;
      p.apronBack.rotation.x = flight*.16;
    }
    if (p.hairL) {
      const bounce = .29*(pulse(t,.66,.93,1.05,1.27)-.55*crouch);
      p.hairL.rotation.z += bounce;
      p.hairR.rotation.z -= bounce;
    }
    curl(p,.22*(1-lifted),.22*(1-lifted));
  } else {
    p.bodyPivot.rotation.x += (elder ? .089 : .04)*delight;
    // The painted hands have different widths. Stop the fingertips at the
    // centre line on the contact beat, keeping knuckles outside the blouse.
    const contact = p.assetId === 'ba_tu' ? .033 : p.assetId === 'guest_man' ? .029 :
      p.assetId === 'guest_elder' ? .024 : lan ? .015 : .010;
    for (const sign of [-1,1]) {
      const hand = sign === -1 ? p.handL : p.handR;
      hand.rotation.set(mix(hand.rotation.x,-.23,delight), mix(hand.rotation.y,sign*.08,delight),
        mix(hand.rotation.z,sign*.27,delight));
      reachTo.set(sign*mix(.101,contact,beat), .042 + .012*beat, .177);
      reachPalm(p,reachTo,delight,sign);
    }
    curl(p,.2-.14*delight,.2-.14*delight);
  }
  face(p,t,reduced,{ smile: .23+.77*delight, talk: (jumps ? .68 : .31)*delight,
    close: reduced ? 0 : pulse(t,.62,.75,.98,1.13) });
}

function evaluateAlbum(p, album, time, dt, reduced) {
  // A repeated tap replays the greeting. Start at the current pose even
  // when the same gesture is restarted midway through a wave.
  const key = album.pose + '/' + album.since;
  if (p.gesture !== key) p.motion = null;
  changeGesture(p, key, time, reduced);
  const t = time - album.since;
  if (album.pose === 2) {
    poseService(p, t, dt, 2.14, false, null, reduced);
    p.head.rotation.x += .17;
    hair(p, t*3, reduced ? 0 : 1, p.head.rotation.y);
  } else {
    poseDock(p, t, reduced, { elder: p.assetId === 'ba_tu' || p.assetId === 'guest_elder',
      child: p.assetId === 'guest_girl_mai',
      greeting: album.pose === 1, transition: false });
    if (album.pose === 3) celebrate(p, t%4.18, reduced);
  }
  blendGesture(p, time, .31);
}

function rigPose(p,time,reduced,handPose,evaluate) {
  const outer=beginRigPose(p,time,reduced,handPose);
  try { return evaluate(); } finally { finishRigPose(p,outer,blendGesture); }
}
export function poseDock(p,time,reduced,options={}) {
  return rigPose(p,time,reduced,options.greeting?'open_wave':'relaxed',()=>evaluateDock(p,time,reduced,options));
}
export function poseService(p,time,dt,speed,carrying,action,reduced) {
  rigMotion(p,'service');
  return rigPose(p,time,reduced,carrying||action?.releasing?'tray_support':'relaxed',()=>evaluateService(p,time,dt,speed,carrying,action,reduced));
}
export function poseDining(p,time,dt,child,eating,impatient,reduced,offset,gaze=0,thanks=Infinity) {
  rigMotion(p,'dining');
  return rigPose(p,time,reduced,eating?'spoon_grip':'relaxed',()=>evaluateDining(p,time,dt,child,eating,impatient,reduced,offset,gaze,thanks));
}
export function poseSwim(actor,state,time,dt,speed,underwater,reduced) {
  rigMotion(actor.userData.parts,'swim');
  return rigPose(actor.userData.parts,time,reduced,'swim_open',()=>evaluateSwim(actor,state,time,dt,speed,underwater,reduced));
}
export function celebrate(p,elapsed,reduced) {
  return rigPose(p,elapsed,reduced,'open_wave',()=>evaluateCelebrate(p,elapsed,reduced));
}
export function poseAlbum(p,album,time,dt,reduced) {
  const pose=album.pose===1||album.pose===3?'open_wave':'relaxed';
  return rigPose(p,time,reduced,pose,()=>evaluateAlbum(p,album,time,dt,reduced));
}
function rigMotion(p,owner) {
  if (!p.rig || p.rig.motionOwner === owner) return;
  // The scene can seed a stride before its first call. Only discard state
  // when switching between controllers with incompatible motion channels.
  if (p.rig.motionOwner != null) p.motion = null;
  p.rig.motionOwner = owner;
}
