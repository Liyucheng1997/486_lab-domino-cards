import RAPIER from '@dimforge/rapier3d-compat';
import { DOMINO, GRAVITY } from './config.js';

const MAX_STEP = 1 / 120;   // 骨牌很薄，子步长要小才不会穿透

export async function createPhysics() {
  await RAPIER.init();

  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });

  const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -1, 0));
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(500, 1, 500)
      .setFriction(0.9)
      .setRestitution(0)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max),   // 骨牌与地面摩擦大，不打滑
    ground,
  );

  // 骨牌之间摩擦小，连锁才顺
  const dominoCollider = RAPIER.ColliderDesc.cuboid(DOMINO.w / 2, DOMINO.h / 2, DOMINO.t / 2)
    .setFriction(0.3)
    .setRestitution(0.02)
    .setDensity(1);

  function addDomino(x, z, yaw) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, DOMINO.h / 2, z)
        .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
        .setAngularDamping(0.05)
        .setSleeping(true),
    );
    world.createCollider(dominoCollider, body);
    return body;
  }

  function step(simDt) {
    if (simDt <= 0) return;
    const n = Math.min(4, Math.max(1, Math.ceil(simDt / MAX_STEP)));
    world.timestep = simDt / n;
    for (let i = 0; i < n; i++) world.step();
  }

  return { RAPIER, world, addDomino, step };
}
