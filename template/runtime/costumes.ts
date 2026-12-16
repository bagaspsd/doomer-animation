// Bridge: the costume ids of template/characters/catalog.json -> registered StumbleSpecs, until the traced-rig costume module
// (src/engine/char/costume.ts, data-driven garments) takes over. Reuses the client-approved Titanic garments. Idempotent.
import { costume, registerOutfit, SPECS } from '../../src/engine/stumbledraw';
import { COSTUMES } from '../../src/films/titanic2/costumes';

let done = false;
export function registerCatalogCostumes() {
  if (done) return;
  done = true;
  for (const [k, v] of Object.entries(COSTUMES)) if (!SPECS[k]) registerOutfit(k, costume(v));
  if (!SPECS.passenger_suit) registerOutfit('passenger_suit', SPECS.gentleman);
}
