/** Cosmetic instance pose; no movement or combat state is predicted here. */
export interface EnemyPose {
  yaw?: number;
  bob?: number;
  /** Y scale; horizontal scale compensates to preserve volume. */
  squash?: number;
  /** Brief warm per-instance hit tint, from zero to one. */
  hit?: number;
}

export interface CreatureMotionInput {
  id: string;
  heading: number;
  timeMs: number;
  moving: boolean;
  frozen: boolean;
  reducedMotion: boolean;
  hitElapsedMs?: number;
}

export const CREATURE_STRIDE_MS = 520;
export const CREATURE_HIT_MS = 150;

export function getCreaturePose(input: CreatureMotionInput): EnemyPose {
  const pose: EnemyPose = { yaw: input.heading, bob: 0, squash: 1, hit: 0 };
  if (input.reducedMotion) return pose;
  if (input.hitElapsedMs !== undefined && input.hitElapsedMs >= 0)
    pose.hit = Math.max(0, 1 - input.hitElapsedMs / CREATURE_HIT_MS);
  if (!input.moving || input.frozen) return pose;
  let hash = 0;
  for (let i = 0; i < input.id.length; i++)
    hash = (Math.imul(hash, 31) + input.id.charCodeAt(i)) | 0;
  const phase = ((hash >>> 0) % 1024) / 1024;
  const stride = Math.sin((input.timeMs / CREATURE_STRIDE_MS + phase) * Math.PI * 2);
  pose.bob = 0.035 * (0.5 + 0.5 * stride);
  pose.squash = 1 + stride * 0.035;
  return pose;
}
