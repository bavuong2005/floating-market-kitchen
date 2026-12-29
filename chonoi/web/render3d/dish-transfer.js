import * as THREE from '../vendor/three.module.min.js';

// The sim moves a dish between slots in one tick. Animate the destination's
// existing mesh from the previous frame's pose. No second plate or timer in
// the simulation. The moving hand, deck and boat remain live destinations.
const end = new THREE.Matrix4(), current = new THREE.Matrix4();
const position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
const follow = new THREE.Vector3();

export class DishTransfer {
  constructor(source, destination, at, release = false, hand = null) {
    this.destination = destination;
    this.at = at;
    this.duration = release ? .36 : .28;
    this.release = release;
    this.hand = hand;
    source.updateWorldMatrix(true, false);
    this.position = new THREE.Vector3();
    this.rotation = new THREE.Quaternion();
    this.scale = new THREE.Vector3();
    source.matrixWorld.decompose(this.position, this.rotation, this.scale);
  }

  finish() {
    if (this.mesh && this.mesh.parent === this.parent) {
      this.rest.decompose(this.mesh.position, this.mesh.quaternion, this.mesh.scale);
    }
    return false;
  }

  update(now, reducedMotion) {
    // The rim stays on Vy's fingers during the first part of the reach.
    const progress = THREE.MathUtils.smoothstep(now-this.at, this.release ? .047 : 0, this.duration);
    if (reducedMotion || progress >= 1) return this.finish();
    if (!this.mesh) {
      const target = this.destination();
      if (!target?.parent) return false;
      this.mesh = target;
      this.parent = target.parent;
      target.updateMatrix();
      this.rest = target.matrix.clone();
    }
    const { mesh, parent } = this;
    if (mesh.parent !== parent) return false;
    parent.updateWorldMatrix(true, false);
    end.multiplyMatrices(parent.matrixWorld, this.rest).decompose(position, rotation, scale);
    position.lerp(this.position, 1-progress);
    // Follow the actual wrists during extension. After release the player
    // can move away freely without pulling the meal back off the table.
    if (this.hand && now-this.at < .2) {
      this.hand.getWorldPosition(follow).sub(this.position).clampLength(0,.145);
      position.addScaledVector(follow,1-THREE.MathUtils.smoothstep(now-this.at,.09,.2));
    }
    // Let the rim clear the table, then slide the dish the rest of the way.
    const rise = this.release ? .047*(1-THREE.MathUtils.smoothstep(progress,.12,.61)) : .13;
    position.y += rise*4*progress*(1-progress);
    rotation.slerp(this.rotation, 1-progress);
    scale.lerp(this.scale, 1-progress);
    end.compose(position, rotation, scale);
    current.copy(parent.matrixWorld).invert().multiply(end);
    current.decompose(mesh.position, mesh.quaternion, mesh.scale);
    return true;
  }
}

