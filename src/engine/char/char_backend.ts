// The ONE file that binds pose_adapter.ts to the rig modules. In the adapter9 workspace it points at ./stubs/*.
// DIRECTOR: after merging heads.ts / body.ts / costume.ts / npc.ts / hands.ts, change the five imports to './heads' './body' './costume' './npc' './hands'
// (and fix the few signature differences HERE, with small wrappers, not in pose_adapter.ts).
import * as heads_ from './heads';
import * as body_ from './body';
import * as costume_ from './costume';
import * as npc_ from './npc';
import * as hands_ from './hands_api';
import type { BodyAPI, CostumeAPI, HandsAPI, HeadsAPI, NpcAPI } from './char_types';

export const heads = heads_ as unknown as HeadsAPI;
export const body = body_ as unknown as BodyAPI;
export const costume = costume_ as unknown as CostumeAPI;
export const npc = npc_ as unknown as NpcAPI;
export const hands = hands_ as unknown as HandsAPI;
