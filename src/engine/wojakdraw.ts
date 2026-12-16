// REPLACED in round 9. The procedural drawing is gone: White Wojak / Gray NPC are the traced sheet art, rigged in src/engine/char/*.
// This file only keeps the public surface the films import (`drawWojak`, `wojakSpec`, `CharKind`, `WojakSpec`) so they keep working unchanged.
import type { StumbleSpec } from './stumbledraw';
export { drawWojak, wojakSpec, drawChar, makeDrawer, specFromCast } from './char/pose_adapter';
export type { RigSpec as WojakSpec } from './char/pose_adapter';
export type CharKind = 'wojak' | 'npc';
export type { StumbleSpec };
