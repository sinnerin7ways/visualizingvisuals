import type { Vec2 } from '../../game-engine/physics2d';

export type { Vec2 };

export interface WallSegment {
  id: string;
  a: Vec2;
  b: Vec2;
  restitution?: number;
  /** Optional one-way normal: ball only collides if approaching against this unit normal. */
  oneWayNormal?: Vec2;
  /** Visual styling hint shared with the 3D renderer. */
  kind?: 'outer' | 'rail' | 'guide' | 'gate' | 'slingshot-wall';
}

export interface BumperDef {
  id: string;
  x: number;
  y: number;
  radius: number;
  kickSpeed: number;
  color: string;
  points: number;
}

export interface SlingshotDef {
  id: string;
  /** Triangle vertices: active kicker face is a -> b; c is the back corner. */
  a: Vec2;
  b: Vec2;
  c: Vec2;
  kickSpeed: number;
  color: string;
  points: number;
}

export interface DropTargetDef {
  id: string;
  a: Vec2;
  b: Vec2;
  color: string;
  points: number;
}

export interface RolloverDef {
  id: string;
  x: number;
  y: number;
  radius: number;
  label: string;
  color: string;
}

export interface WormholeDef {
  id: string;
  x: number;
  y: number;
  pullRadius: number;
  captureRadius: number;
  ejectAngleRad: number;
  ejectSpeed: number;
  color: string;
}

export interface TunnelDef {
  id: string;
  entry: Vec2;
  exit: Vec2;
  entryRadius: number;
  ejectAngleRad: number;
  ejectSpeed: number;
  durationSec: number;
  color: string;
}

export interface FlipperDef {
  id: 'left' | 'right';
  pivot: Vec2;
  length: number;
  baseRadius: number;
  tipRadius: number;
  restAngle: number;
  activeAngle: number;
  /** Angular speed in radians/sec when swinging up. */
  upSpeed: number;
  /** Angular speed in radians/sec when returning to rest. */
  downSpeed: number;
}

export interface FlipperState {
  def: FlipperDef;
  angle: number;
  angularVelocity: number;
  pressed: boolean;
}

export interface BallState {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  /** Wormhole capture state */
  capturedTimer: number;
  wormholeCooldown: number;
  /** Hyperspace tunnel transit state (0 = outside tunnel, >0 = remaining seconds) */
  tunnelTimer: number;
  tunnelCooldown: number;
  /** Anti-stuck position-radius watchdog for balls stalled or jittering in a pocket */
  stuckTimer: number;
  anchorX: number;
  anchorY: number;
  /** Tracks rollover cooldowns per lane id */
  rolloverCooldowns: Record<string, number>;
}

export interface DropTargetState {
  def: DropTargetDef;
  down: boolean;
}

export interface RolloverState {
  def: RolloverDef;
  lit: boolean;
}

export interface InputState {
  leftFlipper: boolean;
  rightFlipper: boolean;
  plungerHeld: boolean;
}

export type PhysicsEvent =
  | { type: 'bumperHit'; id: string; x: number; y: number; color: string; intensity: number }
  | { type: 'slingshotHit'; id: string; x: number; y: number; color: string }
  | { type: 'targetHit'; id: string; x: number; y: number; color: string; allDown: boolean }
  | { type: 'rollover'; id: string; x: number; y: number; color: string }
  | { type: 'wormholeCapture'; x: number; y: number; color: string }
  | { type: 'wormholeEject'; x: number; y: number; color: string }
  | { type: 'tunnelEnter'; x: number; y: number; color: string }
  | { type: 'tunnelExit'; x: number; y: number; color: string }
  | { type: 'wallHit'; x: number; y: number; speed: number }
  | { type: 'flipperHit'; id: 'left' | 'right'; x: number; y: number; speed: number }
  | { type: 'plungerLaunch'; power: number }
  | { type: 'nudge'; dx: number; dy: number }
  | { type: 'drain'; ballId: number };
