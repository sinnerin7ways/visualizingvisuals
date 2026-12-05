import {
  BALL_RADIUS,
  BUMPERS,
  DROP_TARGETS,
  FLIPPERS,
  HYPERSPACE_TUNNEL,
  PLUNGER_CONFIG,
  ROLLOVERS,
  SLINGSHOTS,
  TABLE_BOUNDS,
  TABLE_WALLS,
  WORMHOLE,
} from './tableLayout';
import type {
  BallState,
  DropTargetState,
  FlipperState,
  InputState,
  PhysicsEvent,
  RolloverState,
  Vec2,
} from './types';

/** Inclined table gravity (units/s^2 along +y). */
const GRAVITY = 15.8;
/** Gentle velocity damping per physics substep. */
const SUBSTEP_DRAG = 0.99945;
const MAX_SPEED = 30.0;
const SUBSTEPS = 8;
const WORMHOLE_HOLD_SEC = 0.42;
const WORMHOLE_COOLDOWN_SEC = 1.6;
const TUNNEL_COOLDOWN_SEC = 1.8;
const ROLLOVER_COOLDOWN_SEC = 0.55;

interface ClosestPointResult {
  cx: number;
  cy: number;
  t: number;
  distSq: number;
}

function closestPointOnSegment(px: number, py: number, a: Vec2, b: Vec2): ClosestPointResult {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  let t = 0;
  if (lenSq > 1e-9) {
    t = ((px - a.x) * abx + (py - a.y) * aby) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  const dx = px - cx;
  const dy = py - cy;
  return { cx, cy, t, distSq: dx * dx + dy * dy };
}

export class PinballPhysics {
  balls: BallState[] = [];
  flippers: FlipperState[];
  dropTargets: DropTargetState[];
  rollovers: RolloverState[];

  /** 0 = resting, 1 = fully pulled back */
  plungerCompression = 0;
  private wasPlungerHeld = false;
  private nextBallId = 1;
  private nudgeCooldown = 0;
  tiltMeter = 0;

  constructor() {
    this.flippers = FLIPPERS.map((def) => ({
      def,
      angle: def.restAngle,
      angularVelocity: 0,
      pressed: false,
    }));
    this.dropTargets = DROP_TARGETS.map((def) => ({ def, down: false }));
    this.rollovers = ROLLOVERS.map((def) => ({ def, lit: false }));
  }

  spawnBallInLane(): BallState {
    const ball: BallState = {
      id: this.nextBallId++,
      x: PLUNGER_CONFIG.laneCenterX,
      y: PLUNGER_CONFIG.spawnY,
      vx: 0,
      vy: 0,
      radius: BALL_RADIUS,
      capturedTimer: 0,
      wormholeCooldown: 0,
      tunnelTimer: 0,
      tunnelCooldown: 0,
      stuckTimer: 0,
      anchorX: PLUNGER_CONFIG.laneCenterX,
      anchorY: PLUNGER_CONFIG.spawnY,
      rolloverCooldowns: {},
    };
    this.balls.push(ball);
    return ball;
  }

  spawnBonusBall(): BallState {
    const ball: BallState = {
      id: this.nextBallId++,
      x: WORMHOLE.x,
      y: WORMHOLE.y,
      vx: Math.cos(WORMHOLE.ejectAngleRad) * 11.5,
      vy: Math.sin(WORMHOLE.ejectAngleRad) * 11.5,
      radius: BALL_RADIUS,
      capturedTimer: 0,
      wormholeCooldown: WORMHOLE_COOLDOWN_SEC,
      tunnelTimer: 0,
      tunnelCooldown: TUNNEL_COOLDOWN_SEC,
      stuckTimer: 0,
      anchorX: WORMHOLE.x,
      anchorY: WORMHOLE.y,
      rolloverCooldowns: {},
    };
    this.balls.push(ball);
    return ball;
  }

  resetDropTargets(): void {
    for (const target of this.dropTargets) {
      target.down = false;
    }
  }

  resetRollovers(): void {
    for (const lane of this.rollovers) {
      lane.lit = false;
    }
  }

  shiftRollovers(dir: -1 | 1): void {
    if (this.rollovers.length < 2) return;
    const prev = this.rollovers.map((r) => r.lit);
    const n = prev.length;
    for (let i = 0; i < n; i++) {
      const from = (i - dir + n) % n;
      this.rollovers[i].lit = prev[from];
    }
  }

  isBallInShooterLane(ball: BallState): boolean {
    return ball.x > TABLE_BOUNDS.shooterDividerX + 0.05 && ball.y > 4.5;
  }

  hasBallReadyToLaunch(): boolean {
    return this.balls.some((b) => this.isBallInShooterLane(b));
  }

  nudge(dx: number, dy: number, events: PhysicsEvent[]): boolean {
    if (this.nudgeCooldown > 0) return false;
    this.nudgeCooldown = 0.25;
    this.tiltMeter = Math.min(3, this.tiltMeter + 1);
    for (const ball of this.balls) {
      if (ball.capturedTimer > 0 || ball.tunnelTimer > 0) continue;
      ball.vx += dx;
      ball.vy += dy;
    }
    events.push({ type: 'nudge', dx, dy });
    return true;
  }

  /**
   * Advances physics by a fixed frame dt (typically 1/60s) using 8 internal substeps.
   */
  step(dt: number, input: InputState): PhysicsEvent[] {
    const events: PhysicsEvent[] = [];
    const subDt = dt / SUBSTEPS;

    if (this.nudgeCooldown > 0) this.nudgeCooldown = Math.max(0, this.nudgeCooldown - dt);
    if (this.tiltMeter > 0) this.tiltMeter = Math.max(0, this.tiltMeter - dt * 0.25);

    this.updatePlunger(dt, input.plungerHeld, events);

    this.flippers[0].pressed = input.leftFlipper;
    this.flippers[1].pressed = input.rightFlipper;

    for (let s = 0; s < SUBSTEPS; s++) {
      this.stepFlippers(subDt);
      this.stepBalls(subDt, events);
      this.resolveBallBallCollisions();
    }

    // Check drains after substeps
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      if (b.y > TABLE_BOUNDS.drainY && b.x < TABLE_BOUNDS.shooterDividerX) {
        this.balls.splice(i, 1);
        events.push({ type: 'drain', ballId: b.id });
      }
    }

    return events;
  }

  private updatePlunger(dt: number, held: boolean, events: PhysicsEvent[]): void {
    if (held) {
      this.plungerCompression = Math.min(1, this.plungerCompression + dt * 1.15);
    } else if (this.wasPlungerHeld && this.plungerCompression > 0) {
      const power = this.plungerCompression;
      // Launch any ball sitting in the shooter lane
      let launched = false;
      for (const ball of this.balls) {
        if (this.isBallInShooterLane(ball) && ball.y > 5.6) {
          const jitter = 0.96 + Math.random() * 0.08;
          const speed =
            (PLUNGER_CONFIG.minLaunchSpeed +
              power * (PLUNGER_CONFIG.maxLaunchSpeed - PLUNGER_CONFIG.minLaunchSpeed)) *
            jitter;
          ball.vy = -speed;
          ball.vx = (Math.random() - 0.5) * 0.25;
          launched = true;
        }
      }
      if (launched) {
        events.push({ type: 'plungerLaunch', power });
      }
      this.plungerCompression = 0;
    } else if (!held && this.plungerCompression > 0) {
      this.plungerCompression = Math.max(0, this.plungerCompression - dt * 8);
    }
    this.wasPlungerHeld = held;
  }

  private stepFlippers(subDt: number): void {
    for (const f of this.flippers) {
      const target = f.pressed ? f.def.activeAngle : f.def.restAngle;
      const diff = target - f.angle;
      if (Math.abs(diff) < 1e-4) {
        f.angle = target;
        f.angularVelocity = 0;
        continue;
      }
      const speed = f.pressed ? f.def.upSpeed : f.def.downSpeed;
      const maxDelta = speed * subDt;
      const delta = Math.abs(diff) <= maxDelta ? diff : Math.sign(diff) * maxDelta;
      f.angle += delta;
      f.angularVelocity = delta / subDt;
    }
  }

  private stepBalls(subDt: number, events: PhysicsEvent[]): void {
    const plungerTopY =
      PLUNGER_CONFIG.restY +
      this.plungerCompression * (PLUNGER_CONFIG.maxPullY - PLUNGER_CONFIG.restY);

    for (const ball of this.balls) {
      // Tick cooldowns
      if (ball.wormholeCooldown > 0) {
        ball.wormholeCooldown = Math.max(0, ball.wormholeCooldown - subDt);
      }
      if (ball.tunnelCooldown > 0) {
        ball.tunnelCooldown = Math.max(0, ball.tunnelCooldown - subDt);
      }
      for (const laneId of Object.keys(ball.rolloverCooldowns)) {
        ball.rolloverCooldowns[laneId] -= subDt;
        if (ball.rolloverCooldowns[laneId] <= 0) {
          delete ball.rolloverCooldowns[laneId];
        }
      }

      // Sub-surface Hyperspace Tunnel transit
      if (ball.tunnelTimer > 0) {
        ball.tunnelTimer -= subDt;
        const progress = 1 - Math.max(0, ball.tunnelTimer) / HYPERSPACE_TUNNEL.durationSec;
        const midX = 0.25;
        const midY = -3.75;
        const inv = 1 - progress;
        // Smooth quadratic Bezier under the glass deck
        ball.x = inv * inv * HYPERSPACE_TUNNEL.entry.x + 2 * inv * progress * midX + progress * progress * HYPERSPACE_TUNNEL.exit.x;
        ball.y = inv * inv * HYPERSPACE_TUNNEL.entry.y + 2 * inv * progress * midY + progress * progress * HYPERSPACE_TUNNEL.exit.y;
        ball.vx = 0;
        ball.vy = 0;

        if (ball.tunnelTimer <= 0) {
          const jitter = (Math.random() - 0.5) * 0.2;
          const a = HYPERSPACE_TUNNEL.ejectAngleRad + jitter;
          ball.x = HYPERSPACE_TUNNEL.exit.x;
          ball.y = HYPERSPACE_TUNNEL.exit.y;
          ball.vx = Math.cos(a) * HYPERSPACE_TUNNEL.ejectSpeed;
          ball.vy = Math.sin(a) * HYPERSPACE_TUNNEL.ejectSpeed;
          ball.tunnelCooldown = TUNNEL_COOLDOWN_SEC;
          events.push({
            type: 'tunnelExit',
            x: HYPERSPACE_TUNNEL.exit.x,
            y: HYPERSPACE_TUNNEL.exit.y,
            color: HYPERSPACE_TUNNEL.color,
          });
        }
        continue;
      }

      // Wormhole capture hold
      if (ball.capturedTimer > 0) {
        ball.capturedTimer -= subDt;
        // Swirl gently around wormhole center
        const angle = ball.capturedTimer * 16;
        const r = Math.max(0, ball.capturedTimer / WORMHOLE_HOLD_SEC) * 0.16;
        ball.x = WORMHOLE.x + Math.cos(angle) * r;
        ball.y = WORMHOLE.y + Math.sin(angle) * r;
        ball.vx = 0;
        ball.vy = 0;

        if (ball.capturedTimer <= 0) {
          const jitter = (Math.random() - 0.5) * 0.24;
          const a = WORMHOLE.ejectAngleRad + jitter;
          ball.vx = Math.cos(a) * WORMHOLE.ejectSpeed;
          ball.vy = Math.sin(a) * WORMHOLE.ejectSpeed;
          ball.wormholeCooldown = WORMHOLE_COOLDOWN_SEC;
          events.push({
            type: 'wormholeEject',
            x: WORMHOLE.x,
            y: WORMHOLE.y,
            color: WORMHOLE.color,
          });
        }
        continue;
      }

      // Apply gravity + gentle drag
      ball.vy += GRAVITY * subDt;
      ball.vx *= SUBSTEP_DRAG;
      ball.vy *= SUBSTEP_DRAG;

      // Hyperspace Tunnel entry check
      if (ball.tunnelCooldown <= 0) {
        const tx = HYPERSPACE_TUNNEL.entry.x - ball.x;
        const ty = HYPERSPACE_TUNNEL.entry.y - ball.y;
        if (tx * tx + ty * ty < HYPERSPACE_TUNNEL.entryRadius * HYPERSPACE_TUNNEL.entryRadius) {
          ball.tunnelTimer = HYPERSPACE_TUNNEL.durationSec;
          ball.vx = 0;
          ball.vy = 0;
          events.push({
            type: 'tunnelEnter',
            x: HYPERSPACE_TUNNEL.entry.x,
            y: HYPERSPACE_TUNNEL.entry.y,
            color: HYPERSPACE_TUNNEL.color,
          });
          continue;
        }
      }

      // Wormhole gravitational pull & capture
      if (ball.wormholeCooldown <= 0) {
        const wx = WORMHOLE.x - ball.x;
        const wy = WORMHOLE.y - ball.y;
        const wDist = Math.hypot(wx, wy);
        if (wDist < WORMHOLE.captureRadius) {
          ball.capturedTimer = WORMHOLE_HOLD_SEC;
          ball.vx = 0;
          ball.vy = 0;
          events.push({
            type: 'wormholeCapture',
            x: WORMHOLE.x,
            y: WORMHOLE.y,
            color: WORMHOLE.color,
          });
          continue;
        } else if (wDist < WORMHOLE.pullRadius && wDist > 0.05) {
          const pullStrength = (1 - wDist / WORMHOLE.pullRadius) * 14.0;
          ball.vx += (wx / wDist) * pullStrength * subDt;
          ball.vy += (wy / wDist) * pullStrength * subDt;
        }
      }

      // Clamp max velocity
      const spd = Math.hypot(ball.vx, ball.vy);
      if (spd > MAX_SPEED) {
        const scale = MAX_SPEED / spd;
        ball.vx *= scale;
        ball.vy *= scale;
      }

      // Position-radius anti-stuck watchdog: catches both stalled AND jittering trapped balls
      if (!this.isBallInShooterLane(ball)) {
        const movedDist = Math.hypot(ball.x - ball.anchorX, ball.y - ball.anchorY);
        if (movedDist < 0.38) {
          ball.stuckTimer += subDt;
          if (ball.stuckTimer > 1.05) {
            const toCenterX = TABLE_BOUNDS.playfieldCenterX - ball.x;
            const norm = Math.hypot(toCenterX, 1) || 1;
            ball.vx = (toCenterX / norm) * 6.5 + (Math.random() - 0.5) * 2.0;
            ball.vy = -5.5;
            ball.stuckTimer = 0;
            ball.anchorX = ball.x;
            ball.anchorY = ball.y;
          }
        } else {
          ball.anchorX = ball.x;
          ball.anchorY = ball.y;
          ball.stuckTimer = 0;
        }
      } else {
        ball.anchorX = ball.x;
        ball.anchorY = ball.y;
        ball.stuckTimer = 0;
      }

      // Integrate position
      ball.x += ball.vx * subDt;
      ball.y += ball.vy * subDt;

      // Plunger surface collision inside shooter lane
      if (this.isBallInShooterLane(ball) && ball.y + ball.radius > plungerTopY) {
        ball.y = plungerTopY - ball.radius;
        if (ball.vy > 0) {
          ball.vy = -ball.vy * 0.22;
          if (Math.abs(ball.vy) < 0.35) ball.vy = 0;
        }
        ball.vx *= 0.85;
      }

      // 1. Static wall segments (including one-way shooter gate)
      for (const wall of TABLE_WALLS) {
        this.collideSegment(ball, wall.a, wall.b, wall.restitution ?? 0.5, wall.oneWayNormal, events);
      }

      // 2. Pop bumpers
      for (const bumper of BUMPERS) {
        const dx = ball.x - bumper.x;
        const dy = ball.y - bumper.y;
        const minDist = ball.radius + bumper.radius;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDist * minDist && distSq > 1e-9) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          ball.x = bumper.x + nx * minDist;
          ball.y = bumper.y + ny * minDist;

          const incomingSpeed = Math.hypot(ball.vx, ball.vy);
          const outSpeed = Math.max(bumper.kickSpeed, incomingSpeed * 1.08);
          ball.vx = nx * outSpeed;
          ball.vy = ny * outSpeed;

          events.push({
            type: 'bumperHit',
            id: bumper.id,
            x: bumper.x,
            y: bumper.y,
            color: bumper.color,
            intensity: Math.min(1, outSpeed / 16),
          });
        }
      }

      // 3. Slingshot active kicker faces
      for (const sling of SLINGSHOTS) {
        const hit = closestPointOnSegment(ball.x, ball.y, sling.a, sling.b);
        if (hit.distSq < ball.radius * ball.radius && hit.distSq > 1e-9) {
          const dist = Math.sqrt(hit.distSq);
          const nx = (ball.x - hit.cx) / dist;
          const ny = (ball.y - hit.cy) / dist;
          ball.x = hit.cx + nx * ball.radius;
          ball.y = hit.cy + ny * ball.radius;

          const vn = ball.vx * nx + ball.vy * ny;
          if (vn < 0) {
            const tx = -ny;
            const ty = nx;
            const vt = ball.vx * tx + ball.vy * ty;
            ball.vx = nx * sling.kickSpeed + tx * vt * 0.7;
            ball.vy = ny * sling.kickSpeed + ty * vt * 0.7;
            events.push({
              type: 'slingshotHit',
              id: sling.id,
              x: hit.cx,
              y: hit.cy,
              color: sling.color,
            });
          }
        }
      }

      // 4. Shield drop targets
      for (const target of this.dropTargets) {
        if (target.down) continue;
        const hit = closestPointOnSegment(ball.x, ball.y, target.def.a, target.def.b);
        const minR = ball.radius + 0.08;
        if (hit.distSq < minR * minR && hit.distSq > 1e-9) {
          const dist = Math.sqrt(hit.distSq);
          const nx = (ball.x - hit.cx) / dist;
          const ny = (ball.y - hit.cy) / dist;
          ball.x = hit.cx + nx * minR;
          ball.y = hit.cy + ny * minR;

          const vn = ball.vx * nx + ball.vy * ny;
          if (vn < 0) {
            ball.vx -= 1.65 * vn * nx;
            ball.vy -= 1.65 * vn * ny;
            target.down = true;
            const allDown = this.dropTargets.every((t) => t.down);
            events.push({
              type: 'targetHit',
              id: target.def.id,
              x: hit.cx,
              y: hit.cy,
              color: target.def.color,
              allDown,
            });
          }
        }
      }

      // 5. Tapered-capsule flippers with angular velocity transfer
      for (const flipper of this.flippers) {
        this.collideFlipper(ball, flipper, events);
      }

      // 6. Rollover lane sensors
      for (const lane of this.rollovers) {
        if (ball.rolloverCooldowns[lane.def.id]) continue;
        const dx = ball.x - lane.def.x;
        const dy = ball.y - lane.def.y;
        const triggerR = lane.def.radius + ball.radius * 0.6;
        if (dx * dx + dy * dy < triggerR * triggerR) {
          ball.rolloverCooldowns[lane.def.id] = ROLLOVER_COOLDOWN_SEC;
          lane.lit = true;
          events.push({
            type: 'rollover',
            id: lane.def.id,
            x: lane.def.x,
            y: lane.def.y,
            color: lane.def.color,
          });
        }
      }
    }
  }

  private collideSegment(
    ball: BallState,
    a: Vec2,
    b: Vec2,
    restitution: number,
    oneWayNormal: Vec2 | undefined,
    events: PhysicsEvent[]
  ): void {
    const hit = closestPointOnSegment(ball.x, ball.y, a, b);
    if (hit.distSq >= ball.radius * ball.radius || hit.distSq <= 1e-9) return;

    const dist = Math.sqrt(hit.distSq);
    const nx = (ball.x - hit.cx) / dist;
    const ny = (ball.y - hit.cy) / dist;

    if (oneWayNormal) {
      // Only block if ball is on the blocking side AND moving into the gate
      const sideDot = nx * oneWayNormal.x + ny * oneWayNormal.y;
      const velDot = ball.vx * oneWayNormal.x + ball.vy * oneWayNormal.y;
      if (sideDot < 0.1 || velDot >= 0) return;
    }

    const vn = ball.vx * nx + ball.vy * ny;
    ball.x = hit.cx + nx * ball.radius;
    ball.y = hit.cy + ny * ball.radius;

    if (vn < 0) {
      ball.vx -= (1 + restitution) * vn * nx;
      ball.vy -= (1 + restitution) * vn * ny;
      if (-vn > 3.5) {
        events.push({ type: 'wallHit', x: hit.cx, y: hit.cy, speed: -vn });
      }
    }
  }

  private collideFlipper(
    ball: BallState,
    flipper: FlipperState,
    events: PhysicsEvent[]
  ): void {
    const { pivot, length, baseRadius, tipRadius } = flipper.def;
    const tip: Vec2 = {
      x: pivot.x + Math.cos(flipper.angle) * length,
      y: pivot.y + Math.sin(flipper.angle) * length,
    };

    const hit = closestPointOnSegment(ball.x, ball.y, pivot, tip);
    const capsuleR = baseRadius + (tipRadius - baseRadius) * hit.t;
    const minDist = ball.radius + capsuleR;

    if (hit.distSq >= minDist * minDist || hit.distSq <= 1e-9) return;

    const dist = Math.sqrt(hit.distSq);
    const nx = (ball.x - hit.cx) / dist;
    const ny = (ball.y - hit.cy) / dist;

    // Push ball cleanly outside the tapered flipper capsule
    ball.x = hit.cx + nx * minDist;
    ball.y = hit.cy + ny * minDist;

    // Surface velocity of the rotating flipper at the contact point: v = omega x r
    const rx = hit.cx - pivot.x;
    const ry = hit.cy - pivot.y;
    const fvx = -flipper.angularVelocity * ry;
    const fvy = flipper.angularVelocity * rx;

    const relVx = ball.vx - fvx;
    const relVy = ball.vy - fvy;
    const relVn = relVx * nx + relVy * ny;

    if (relVn < 0) {
      // Lower restitution when stationary so players can cradle/trap the ball cleanly
      const isSwingingUp = Math.abs(flipper.angularVelocity) > 1.0 && flipper.pressed;
      const restitution = isSwingingUp ? 0.58 : 0.28;
      ball.vx -= (1 + restitution) * relVn * nx;
      ball.vy -= (1 + restitution) * relVn * ny;

      // Slight tangential grip when swinging for crisp aimed shots
      if (isSwingingUp) {
        ball.vx += fvx * 0.16;
        ball.vy += fvy * 0.16;
      }

      if (-relVn > 2.2) {
        events.push({
          type: 'flipperHit',
          id: flipper.def.id,
          x: hit.cx,
          y: hit.cy,
          speed: -relVn,
        });
      }
    }
  }

  private resolveBallBallCollisions(): void {
    const count = this.balls.length;
    if (count < 2) return;
    for (let i = 0; i < count; i++) {
      const a = this.balls[i];
      if (a.capturedTimer > 0 || a.tunnelTimer > 0) continue;
      for (let j = i + 1; j < count; j++) {
        const b = this.balls[j];
        if (b.capturedTimer > 0 || b.tunnelTimer > 0) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDist * minDist && distSq > 1e-9) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) * 0.5;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const vn = rvx * nx + rvy * ny;
          if (vn < 0) {
            const imp = -0.92 * vn;
            a.vx -= imp * nx;
            a.vy -= imp * ny;
            b.vx += imp * nx;
            b.vy += imp * ny;
          }
        }
      }
    }
  }
}
