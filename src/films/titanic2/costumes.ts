// Period costumes for the Titanic story: every character dresses for their role (a captain in a captain's uniform, a seaman in a seaman's
// jersey and wool cap, a stoker in overalls, the ship owner in a black coat and top hat, passengers in 1912 civilian clothes).
// Same Stumble bodies (big head, pill eyes, thick ink) but real, role-true clothes. Register once with registerOutfit; use the keys as outfit names.
import { costume, CostumeJSON, registerOutfit } from '../../engine/stumbledraw';

export const COSTUMES: Record<string, CostumeJSON> = {
  // the captain: navy double-breasted uniform, gold buttons and sleeve stripes, white-topped peaked cap, a white beard
  captain: { skin: 'tan', hat: 'captain', hatColor: '#f4f1e8', hatAccent: '#18204a', top: 'uniform', topColor: '#18265a', topAccent: '#243a86', shirt: '#f4f1e8', tie: '#18265a', pants: '#18265a', shoes: '#101010', buttons: '#e8c64a', stripe: '#e8c64a', epaulets: '#e8c64a', beard: '#ece9e2', cuff: 'white' },
  // first officer: the same uniform, clean-shaven
  officer: { skin: 'peach', hat: 'captain', hatColor: '#f4f1e8', hatAccent: '#18204a', top: 'uniform', topColor: '#1c2c60', topAccent: '#2a418f', shirt: '#f4f1e8', tie: '#18265a', pants: '#1c2c60', shoes: '#101010', buttons: '#e8c64a', stripe: '#e8c64a', epaulets: '#e8c64a', moustache: '#4a3424', cuff: 'white' },
  // a seaman / lookout: breton striped jersey, wool cap, dark trousers, a red neckerchief, rolled cuffs
  sailor: { skin: 'pale', hat: 'beanie', hatColor: '#26386a', hatAccent: '#f1ece0', top: 'tee', topColor: '#f1ece0', stripe: '#24365e', pants: '#2c3140', shoes: '#3a2a1a', scarf: '#b8362a', cuff: 'rolled' },
  // a stoker / engine crew: blue dungarees, flat cap, soot-dark shoes, a rag round the neck
  stoker: { skin: 'olive', hat: 'cap', hatColor: '#4a4036', hatAccent: '#3a322a', top: 'overalls', topColor: '#33496e', shirt: '#cfc6b4', pants: '#33496e', shoes: '#222222', scarf: '#c9b98a', cuff: 'rolled' },
  // the ship owner: black tailcoat, white shirt, silk top hat, a monocle-ish round glass and a waxed moustache
  owner: { skin: 'peach', hat: 'tophat', hatColor: '#14141a', hatAccent: '#3a3a44', top: 'suit', topColor: '#14141c', topAccent: '#2c2c36', shirt: '#ffffff', tie: '#7a1818', pants: '#14141c', shoes: '#0c0c0c', glasses: 'round', moustache: '#2a2018', belt: '#1a1a1c', cuff: 'white' },
  // passengers: a gentleman in a brown three-piece and bowler, a clerk in grey and a flat cap, a lady in a plum dress
  gentleman: { skin: 'tan', hat: 'bowler', hatColor: '#3a2e28', hatAccent: '#241c18', top: 'suit', topColor: '#7a5636', topAccent: '#5a3e26', shirt: '#f2efe8', tie: '#2a4a6a', pants: '#5a4028', shoes: '#2a1a10', moustache: '#3a2a1e', cuff: 'white' },
  clerk: { skin: 'cream', hat: 'cap', hatColor: '#6a6a70', hatAccent: '#55555c', top: 'suit', topColor: '#6c7078', topAccent: '#565a62', shirt: '#f2efe8', tie: '#a8442a', pants: '#585c64', shoes: '#241a12', glasses: 'round', cuff: 'white' },
  lady: { skin: 'pale', hat: 'none', top: 'suit', topColor: '#8a3f7a', topAccent: '#a85a98', shirt: '#f6efe4', tie: '#e8d8a8', pants: '#8a3f7a', shoes: '#3a1a28', hair: 'long', hairColor: '#4a2c1e', cuff: 'white' },
  // a deck steward
  steward: { skin: 'brown', hat: 'cap2', hatColor: '#f4f1e8', hatAccent: '#18204a', top: 'uniform', topColor: '#f1ede2', topAccent: '#18204a', shirt: '#f4f1e8', tie: '#18204a', pants: '#18204a', shoes: '#101010', buttons: '#e8c64a', cuff: 'white' },
};

let done = false;
export function registerCostumes() {
  if (done) return;
  done = true;
  for (const [k, v] of Object.entries(COSTUMES)) registerOutfit(k, costume(v));
}
