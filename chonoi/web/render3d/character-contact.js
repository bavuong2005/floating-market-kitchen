import * as T from '../vendor/three.module.min.js';

// Solve in Body space. The 007-r2 body profile has identity joint rotations
// before the final rest-delta pass. Scratch values never escape this call.
const wrist = new T.Vector3(), target = new T.Vector3(), line = new T.Vector3();
const pole = new T.Vector3(), upper = new T.Vector3(), lower = new T.Vector3();
const v = new T.Vector3(), z = new T.Vector3(), y = new T.Vector3(), x = new T.Vector3();
const inv = new T.Quaternion(), armQ = new T.Quaternion(), foreQ = new T.Quaternion();
const handQ = new T.Quaternion(), level = new T.Quaternion(), tool = new T.Quaternion();
const basis = new T.Matrix4(), up = new T.Vector3(0,1,0), forward = new T.Vector3(0,0,1);

function reach(parts, side, socket, destination, rotation, amount) {
  const arm = side > 0 ? parts.rightArm : parts.leftArm;
  const fore = side > 0 ? parts.forearmR : parts.forearmL;
  const hand = side > 0 ? parts.handR : parts.handL;
  // Solve for the wrist, accounting for the rotated surface offset. The
  // support normal and the grip centreline are constraints as well as points.
  handQ.copy(rotation).multiply(inv.copy(socket.quaternion).invert());
  wrist.copy(destination).sub(v.copy(socket.position).applyQuaternion(handQ));
  const a = fore.position.length(), b = hand.position.length();
  line.subVectors(wrist, arm.position);
  const length = T.MathUtils.clamp(line.length(), Math.abs(a-b)+.0003, a+b-.0003);
  line.normalize();
  pole.set((socket===parts.rig.sockets['grip.L'] ? .38 : .51)*side,-1,-.18);
  pole.addScaledVector(line,-line.dot(pole)).normalize();
  const along = (a*a - b*b + length*length) / (2*length);
  upper.copy(line).multiplyScalar(along).addScaledVector(pole, Math.sqrt(Math.max(0,a*a-along*along)));
  lower.copy(line).multiplyScalar(length).sub(upper).normalize();
  upper.normalize();
  // Parallel transport the palm roll up the forearm. This keeps axial
  // rotation in the sleeve instead of twisting the wrist seam around itself.
  foreQ.setFromUnitVectors(v.copy(hand.position).normalize().applyQuaternion(handQ),lower).multiply(handQ);
  armQ.setFromUnitVectors(v.copy(fore.position).normalize(), upper);
  inv.setFromUnitVectors(v.copy(fore.position).normalize().applyQuaternion(foreQ), upper).multiply(foreQ);
  armQ.slerp(inv,socket===parts.rig.sockets['grip.L'] ? .56 : .85);
  handQ.premultiply(inv.copy(foreQ).invert());
  foreQ.premultiply(inv.copy(armQ).invert());
  arm.quaternion.slerp(armQ,amount);
  fore.quaternion.slerp(foreQ,amount);
  hand.quaternion.slerp(handQ,amount);
}

function horizontal(parts) {
  // Cancel roll and pitch. Keep the actor's yaw so a turn cannot swap hands.
  inv.multiplyQuaternions(parts.hips.quaternion,parts.bodyPivot.quaternion).invert();
  y.copy(up).applyQuaternion(inv);
  z.copy(forward).addScaledVector(y,-y.z).normalize();
  x.crossVectors(y,z).normalize();
  level.setFromRotationMatrix(basis.makeBasis(x,y,z));
}

export function reachTray(parts, amount, extend, lift, drop) {
  horizontal(parts);
  for (const side of [-1,1]) {
    const socket = parts.rig.sockets[side > 0 ? 'support.L' : 'support.R'];
    target.set(side*.075,.060+.004*lift-drop,.235+.002*extend-.21*drop).applyQuaternion(level);
    reach(parts,side,socket,target,level,amount);
  }
}

export function reachSpoon(parts, tip, bite, length, amount) {
  z.set(-.727-.12*bite,-.20+.68*bite,.69-.88*bite).normalize();
  x.set(.31-.13*bite,.07+.23*bite,.95);
  x.addScaledVector(z,-x.dot(z)).normalize();
  y.crossVectors(z,x);
  tool.setFromRotationMatrix(basis.makeBasis(x,y,z));
  target.copy(tip).addScaledVector(z,-length);
  reach(parts,1,parts.rig.sockets['grip.L'],target,tool,amount);
}

// Apply the last, displayed socket after all gesture blending. The spoon cup
// counter-rotates independently of the wood shaft, including during a turn.
export function followSpoon(parts) {
  const {grip,cup} = parts.spoon, socket = parts.rig.sockets['grip.L'];
  parts.bodyPivot.worldToLocal(socket.getWorldPosition(grip.position));
  parts.bodyPivot.getWorldQuaternion(inv).invert();
  socket.getWorldQuaternion(grip.quaternion).premultiply(inv);
  socket.getWorldQuaternion(tool);
  y.copy(up).applyQuaternion(tool.invert());
  cup.quaternion.setFromUnitVectors(up,y);
  // The utensil enters at full size when the opposition channel clears the
  // shaft. Shrinking the whole spoon draws its bowl through the thumb.
  const targets = parts.rig.poseTargets.get('spoon_grip');
  let error = 0;
  for (const digit of Object.values(parts.rig.hands.L.fingers)) {
    for (const bone of digit) error = Math.max(error,bone.quaternion.angleTo(targets.get(bone)));
  }
  const alpha = 1-T.MathUtils.smoothstep(error,.005,.172);
  grip.visible = alpha > 0;
  for (const material of parts.spoon.materials) material.opacity = alpha;
}
