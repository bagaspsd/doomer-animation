# Adapter interfaces (round 9, pose_adapter)

`pose_adapter.ts` drives the traced rig from the existing `StumblePose`/`StumbleSpec`. It codes ONLY against the signatures in `char_types.ts`
(`HeadsAPI`, `BodyAPI`, `CostumeAPI`, `NpcAPI`, `HandsAPI`), imported through the single file `char_backend.ts`. Stubs live in `stubs/`.
Where a real module differs, fix it with a small wrapper in `char_backend.ts`, not in the adapter.

Frame: 1024 canvas, char units (sheet px x 2.05), figure 900 tall, ctx origin = FEET CENTRE (x512,y1000), y negative = up. Head draws are in a
HEAD-LOCAL frame: origin = neck anchor, adapter has already translated to `frame.neck` (+headDx/Dy) and rotated by the lean.

## heads.ts  (heads agent)
- `drawHead(ctx, kind, HeadState): HeadAnchors`; `headAnchors(kind, HeadState)`; `hasExpr(kind, ExprName)`.
- HeadState: expr, view ('front'|'34'|'back'), facing (+1 right; heads mirrors the 3/4 art when it differs from native), tilt, squash,
  gazeX/gazeY, lid (0..1), eyeScale, mouth (MouthShape; 'none' = expression's own, 'hide' = none), talk 0..1 + mouthW, browLift, browL/browR [lift, tilt],
  sweat (phase 0..1, >=1 steady, undefined none), veins/stubble (true = force on; false = expression default), tear, blush.
- HeadAnchors: neck, headTop, chin, eyeL/R, nose, mouth, hatSeat {x,y,rot,w}, skullW (all after tilt/squash/facing).
- Must resolve every ExprName (nearest fallback). Adapter tries its own fallback chain via hasExpr first (FACE_MAP in pose_adapter.ts).

## body.ts  (body agent)
- `solveBody(kind, BodyState): BodyFrame` (joints after lean/sway/squash/walk/sit; IK for ArmCmd.hand with stretch; FK for ArmCmd.fk=[out,bend], same
  angle convention as StumblePose armL/armR; hand targets in feet-centre frame like StumblePose.handL/R).
- `drawLegs`, `drawTorso` (neck+torso+shorts), `drawArm(side)` (bare upper+forearm, NO hand), all with ctx at feet centre and the same BodyFrame.
- `withPart(ctx, kind, frame, part, fn(ctx, PartInfo))`: sets ctx into the part's local frame and hands the traced silhouette Path2D to fn (costume clips/offsets against it).
  Parts: legL/R footL/R torso neck upperArmL/R foreArmL/R.
- BodyFrame needs wristL/R + handAngleL/R (0 = straight down, + toward +x) and upperRot. The adapter applies dx/dy/rot(about hips y=-330)/squash/bob/mirror itself.
- Arm presets: the adapter resolves legacy `ARMS` names (+armsFrom/armsK blend, armL/R overrides, armsFlop, armsLimp) to FK [out,bend]; body gets numbers.

## costume.ts  (costume agent)
- `loadCostume(CostumeRef | id | legacy StumbleSpec): CostumeDef` (MUST accept the legacy spec so existing films keep working), `drawGarment(ctx, cos, part, PartInfo, view, kind)` called inside withPart,
  `drawHat(ctx, cos, HeadAnchors, view, facing, {lift, rot})` in head-local frame (hat applies hatSeat.rot itself), `hasHat`.

## npc.ts  (npc_modular agent)
- `loadHistorical(ref)`, `drawHistorical(ctx, def, anchors, view, facing, 'behind'|'face'|'top', {lift,rot,hatOff})`, `drawHistoricalBody(ctx, def, part, PartInfo, view)`, `hasHat`, `replacesCostume` (robes/armour).
- A historical hat takes priority over the costume hat. Only kind 'npc' gets historical layers.

## hands.ts / marks.ts  (hands_marks agent)
- `drawHand(ctx, kind, HandGesture, {side, view})` origin = wrist, hand along +y; `drawProp(ctx, kind, prop, {side,text,mirror})` origin = grip point;
  `drawItem(ctx, kind, {kind,x,y,rot,s})` feet-centre frame; `drawMark(ctx, kind, {kind,k,side}, {at, anchors}, mirror)` feet-centre frame, NOT mirrored (stays readable); `gestureFor(prop?, item?)`.

## Cast spec JSON (see story/_cast_schema in HANDOFF)
`{ id, kind:'wojak'|'npc', costume: id | {id, colors, hat, inline}, historical?: presetId | {beard,moustache,hair,hat,glasses,scar,medals,robe,uniform,colors}, scale?, hatOff?, palette? }`
Rule: wojak = host, never historical (throws). Use `specFromCast(cast, legacy?)` / `makeDrawer(cast)`.

## Draw order (fixed by the adapter)
legs -> leg garments -> [far arm in 3/4 view] -> torso -> neck/torso garments -> item(under) -> arms (bare, sleeves, hand, prop) -> head (behind layers, head, face layers, hat/top) -> item(front) -> marks.
If a hand target is at face height (or arms:'headgrab'/handsFront) the head is drawn BEFORE the arms.
