// Shared contract types between pose_adapter.ts and the five rig modules (heads / body / costume / npc / hands+marks).
// OWNER: pose_adapter (round 9). The real modules should export functions with these signatures; where a module's real signature
// differs, only the thin `backend` wrappers at the top of pose_adapter.ts need to change. See ADAPTER_INTERFACES.md.
//
// FRAME: every draw function draws into a 1024x1024 canvas ctx in "char units" (sheet px x 2.05, figure 900 tall, feet at y=1000).
// The adapter sets ctx so that (0,0) = FEET CENTRE (x=512,y=1000), y negative = up. Anchors/joints are in that same frame
// unless the doc says "local".

export type Kind = 'wojak' | 'npc';
export type View = 'front' | '34' | 'back';
export type Vec = [number, number];

/** every expression name the adapter may ask heads.ts for (sheet five + the expressions agent's extras). heads.ts must resolve ANY of them
 *  (falling back to the nearest it has); `heads.hasExpr` lets the adapter pick its own fallback chain first. */
export type ExprName =
  | 'neutral' | 'smirk' | 'angry' | 'shock' | 'worried' | 'sad' // the sheet
  | 'talk' | 'laugh' | 'cry' | 'wink' | 'blink' | 'closed' | 'cold' | 'deadpan' | 'smug' | 'terror' | 'disgust' | 'relieved'
  | 'happy' | 'dizzy' | 'love' | 'sleep' | 'tired' | 'stare';

/** mouth patch names (cut from the expression heads' mouths); 'none' = leave the expression's own mouth, 'hide' = no mouth drawn */
export type MouthShape = 'none' | 'hide' | 'o' | 'scream' | 'gritted' | 'smirk' | 'flat' | 'smile' | 'grin' | 'frown' | 'laugh' | 'wobble' | 'tongue';

/** what the adapter tells heads.ts every frame. Everything optional except expr/view/facing. */
export interface HeadState {
  expr: ExprName;
  view: View; // which turnaround head ('front' | '34' | 'back')
  facing: 1 | -1; // screen direction the head looks (+1 right). The 34 art is mirrored by heads.ts when facing differs from its native facing
  tilt: number; // rad, about the neck anchor
  squash: number; // headSquash (+ short & wide, - tall)
  gazeX: number; // -1..1 pupils (screen space, after facing)
  gazeY: number; // -1 up .. 1 down
  lid: number; // 0 open .. 1 closed (blink / droop)
  eyeScale: number; // 1 normal
  mouth: MouthShape; // 'none' = the expression's own mouth
  talk: number; // 0..1 openness (>0.02 overrides mouth with the talk patch); heads.ts blends o / scream / gritted
  mouthW: number; // 0.6..1.5
  browLift: number; // px, + up (all brows)
  browL: Vec; // [lift px (+ up), tilt rad (+ inner end down)] per brow (screen left / right)
  browR: Vec;
  sweat?: number; // phase 0..1 of the blue drops, undefined = none (the expression's own drops are the default for 'worried'/'terror')
  veins: boolean; // red anger veins (the 'angry' sheet head has them already; this forces them on/off)
  stubble: boolean;
  tear: number; // 0..1 phase of tear streams
  blush: number; // 0..1
}

/** anchors returned by drawHead, in HEAD-LOCAL frame: origin = neck anchor (where the head sits on the body), y up negative, already
 *  including tilt/squash/facing. hats and hair/beard layers are placed from these. */
export interface HeadAnchors {
  neck: Vec;
  headTop: Vec;
  chin: Vec;
  eyeL: Vec;
  eyeR: Vec;
  nose: Vec;
  mouth: Vec;
  earL?: Vec;
  earR?: Vec;
  /** where a hat's brim line sits: centre, rotation (rad, the head's tilt + view foreshortening) and width of the skull at that line */
  hatSeat: { x: number; y: number; rot: number; w: number };
  /** half-width of the skull at the eye line (for glasses, hair fit) */
  skullW: number;
}

/** one arm/hand target. exactly one of `hand` / `fk` / (preset) is used, in this priority. */
export interface ArmCmd {
  hand?: Vec; // IK wrist-of-hand target, feet-centre frame (same contract as StumblePose.handL/handR)
  fk?: Vec; // [out, bend] radians (StumblePose armL/armR contract: out = upper arm from straight-down away from the body; bend = forearm fold)
  elbow: 1 | -1; // +1 elbow out
  stretch: number; // how much the arm may stretch (cartoon) to reach, 0..1
}

export interface BodyState {
  view: View;
  facing: 1 | -1;
  walk?: number; // phase in cycles; undefined = standing
  gait: number; // 1 walk, 1.7 run
  legSpread: number;
  legL: Vec; // extra [dx, lift] px on the foot
  legR: Vec;
  sit: number; // 0..1
  lean: number; // rad, torso lean about the hips (the whole upper body incl. arms and head)
  sway: number; // px upper body sideways
  breath: number; // -1..1
  squash: number; // + short&wide
  bob: number; // px
  armL: ArmCmd;
  armR: ArmCmd;
  armsLimp: number; // 0..1
  rot: number; // whole body rotation about the hips (applied by the ADAPTER with ctx.rotate; body.ts does not need it)
}

/** joints in the feet-centre frame AFTER lean/sway/squash/walk (what hands, items, costume sleeves, the head and hat attach to).
 *  Computed by body.solveBody; drawing functions take the same frame so IK is solved once. */
export interface BodyFrame {
  neck: Vec;
  shoulderL: Vec; shoulderR: Vec;
  elbowL: Vec; elbowR: Vec;
  wristL: Vec; wristR: Vec;
  /** direction the hand points (forearm direction), rad, 0 = straight down, + toward +x (same as stumbledraw's arm angles) */
  handAngleL: number; handAngleR: number;
  hipL: Vec; hipR: Vec;
  kneeL: Vec; kneeR: Vec;
  footL: Vec; footR: Vec;
  /** the upper body's lean (rad) already baked into the joints (neck is where the head attaches); informational: the adapter tilts the head by it */
  upperRot: number;
  /** true when the arm was out of reach and had to stretch */
  stretchedL?: boolean; stretchedR?: boolean;
  /** opaque per-module data the body module needs to draw its parts later (cached solve) */
  priv?: unknown;
}

export type PartName = 'legL' | 'legR' | 'footL' | 'footR' | 'torso' | 'neck' | 'upperArmL' | 'upperArmR' | 'foreArmL' | 'foreArmR' | 'handL' | 'handR';

export type HandGesture = 'open' | 'fist' | 'point' | 'thumb' | 'grip' | 'rim' | 'cover' | 'wave' | 'relax';
export type PropName = 'phone' | 'mug' | 'briefcase' | 'clipboard' | 'flag' | 'binoculars' | 'megaphone' | 'telescope' | 'lantern' | 'sign' | 'wrench' | 'bottle' | 'rope';
export type ItemKind = 'wheel' | 'crate' | 'binocs';
export type MarkKind = '!' | '?' | 'note' | 'heart' | 'anger' | 'star' | 'zzz' | 'dots' | 'bulb' | 'sweat' | 'shock' | 'sparkle';

// ------------------------------------------------------------------ costume (data) -- the costume agent owns the full schema; the adapter only needs these
/** a costume as DATA (JSON). id keys into the costume library; `inline` overrides/extends it; legacy StumbleSpec objects are converted by costume.fromLegacy */
export interface CostumeRef {
  id?: string; // library key e.g. 'captain', 'sailor', 'stoker', 'owner', 'bare'
  inline?: Record<string, unknown>; // a full costume def (garment layers) instead of / on top of the id
  colors?: Record<string, string>; // palette overrides, e.g. { jacket: '#18265a' }
  hat?: string | null; // override the hat id ('none'/null = bare head)
}
/** a historical (NPC) customisation: a preset id (historical.json) or an inline set of modular layers */
export type HistoricalRef = string | { beard?: string; moustache?: string; hair?: string; hat?: string; glasses?: string; scar?: string; medals?: string[]; robe?: string; uniform?: string; colors?: Record<string, string> };

// ------------------------------------------------------------------ the CAST SPEC (JSON a story's cast.json entries reduce to)
export interface CastSpec {
  id: string; // 'fabio', 'lookout', ...
  kind: Kind; // 'wojak' = the time-traveller HOST (never historical) ; 'npc' = every real/historical figure
  costume?: CostumeRef | string; // string = library id
  historical?: HistoricalRef; // npc only. A wojak with `historical` is an ERROR (the adapter throws): White Wojak is never historical
  height?: number; // metres for the billboard (StumbleActor height), informational
  scale?: number; // extra figure scale inside the canvas (default 1)
  hatOff?: boolean;
  palette?: Record<string, string>;
}

// ------------------------------------------------------------------ module APIs the adapter codes against (stubs in ./stubs/, real ones by the other agents)
/** heads.ts */
export interface HeadsAPI {
  /** draw the head with ctx origin = the neck anchor (feet-centre frame translated to body.neck, upper-body lean applied by the adapter). */
  drawHead(ctx: CanvasRenderingContext2D, kind: Kind, st: HeadState): HeadAnchors;
  headAnchors(kind: Kind, st: HeadState): HeadAnchors;
  hasExpr(kind: Kind, name: ExprName): boolean;
}
/** body.ts. All draw calls are made with ctx origin = FEET CENTRE (the adapter has already applied dx/dy/rot/squash/bob). */
export interface BodyAPI {
  solveBody(kind: Kind, st: BodyState): BodyFrame;
  drawLegs(ctx: CanvasRenderingContext2D, kind: Kind, fr: BodyFrame, st: BodyState): void; // bare legs + feet (+ shorts if the body art has them)
  drawTorso(ctx: CanvasRenderingContext2D, kind: Kind, fr: BodyFrame, st: BodyState): void; // neck + torso (skin + ink), no arms
  drawArm(ctx: CanvasRenderingContext2D, kind: Kind, fr: BodyFrame, side: -1 | 1): void; // bare upper arm + forearm (no hand)
  /** set ctx to the part's own frame, call fn with its traced silhouette (so costume can clip / offset against the real body) */
  withPart(ctx: CanvasRenderingContext2D, kind: Kind, fr: BodyFrame, part: PartName, fn: (c: CanvasRenderingContext2D, p: PartInfo) => void): void;
}
export interface PartInfo {
  path: Path2D; // the silhouette in the part's local units (ctx is already transformed to it)
  w: number; h: number;
  anchors: Record<string, Vec>; // local anchors: 'neck','shoulder','elbow','wrist','hip','waist'...
  length?: number;
}
/** costume.ts */
export interface CostumeAPI {
  loadCostume(ref: CostumeRef | string | object /* legacy StumbleSpec */): CostumeDef;
  /** draw a garment for one body part; called inside body.withPart so ctx is in the part's frame */
  drawGarment(ctx: CanvasRenderingContext2D, cos: CostumeDef, part: PartName, p: PartInfo, view: View, kind: Kind): void;
  /** draw the hat in HEAD-LOCAL frame (origin = neck anchor, un-tilted; the hat applies ha.hatSeat.rot itself) */
  drawHat(ctx: CanvasRenderingContext2D, cos: CostumeDef, ha: HeadAnchors, view: View, facing: 1 | -1, o: { lift: number; rot: number }): void;
  hasHat(cos: CostumeDef): boolean;
}
export interface CostumeDef { id: string; [k: string]: unknown }
/** npc.ts (historical modular layers) */
export interface NpcAPI {
  loadHistorical(ref: HistoricalRef): HistoricalDef;
  /** layer: 'behind' (long hair, back of a wig) | 'face' (beard, moustache, glasses, scar) | 'top' (hair, hat). Head-local frame like drawHat. */
  drawHistorical(ctx: CanvasRenderingContext2D, h: HistoricalDef, ha: HeadAnchors, view: View, facing: 1 | -1, layer: 'behind' | 'face' | 'top', o: { lift: number; rot: number; hatOff: boolean }): void;
  /** robes / military coats / armour / medals for a body part (inside body.withPart) */
  drawHistoricalBody(ctx: CanvasRenderingContext2D, h: HistoricalDef, part: PartName, p: PartInfo, view: View): void;
  hasHat(h: HistoricalDef): boolean;
  /** true if the historical outfit replaces the costume garments entirely (robe, armour) */
  replacesCostume(h: HistoricalDef): boolean;
}
export interface HistoricalDef { id: string; [k: string]: unknown }
/** hands.ts + marks.ts */
export interface HandsAPI {
  /** hand in the wrist frame: origin = wrist anchor, hand extends along +y (down) when angle = 0. Adapter rotates ctx. */
  drawHand(ctx: CanvasRenderingContext2D, kind: Kind, g: HandGesture, o: { side: -1 | 1; view: View }): void;
  /** held prop in the hand frame: origin = the grip point, prop's long axis along +y. */
  drawProp(ctx: CanvasRenderingContext2D, kind: Kind, prop: PropName, o: { side: -1 | 1; text?: string; mirror: boolean }): void;
  /** carried / steered item in the feet-centre frame (wheel, crate, binocs) */
  drawItem(ctx: CanvasRenderingContext2D, kind: Kind, it: { kind: ItemKind; x?: number; y?: number; rot?: number; s?: number }): void;
  /** emote mark beside the head. ctx origin = feet centre; `head` = neck position and anchors in that frame */
  drawMark(ctx: CanvasRenderingContext2D, kind: Kind, m: { kind: MarkKind; k: number; side?: 1 | -1 }, head: { at: Vec; anchors: HeadAnchors }, mirror: boolean): void;
  /** hand pose a prop/item needs (e.g. 'grip' for a mug, 'rim' for the wheel) */
  gestureFor(prop?: PropName, item?: ItemKind): HandGesture | undefined;
}
