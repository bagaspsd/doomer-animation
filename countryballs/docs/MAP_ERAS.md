# MAP_ERAS: how historical eras are drawn (CB2.map, engine2/map.js)

Honest limit: Natural Earth (the only vector source we have, npm `world-atlas` countries-10m) contains MODERN borders only.
There are no 1900 or 1942 vectors, so eras are **recolour approximations of modern units**, not redrawn frontiers.

| era (`opts.era`) | what changes | what stays modern (known inaccuracy) |
|---|---|---|
| `modern` (hook, aftermath) | flat pastel per country; the hero (`opts.hero`, default `'indonesia'`, all 7 island groups) is mustard `#F2B22D` (`opts.heroColor`) | - |
| `modern2` | same as modern (alternative slot for a second modern look; with `hero:null` Indonesia shows per-island pastels) | - |
| `colonial1900` (rivals scene) | Indonesia (all island groups, incl. West Papua) = Dutch orange `#D89A5F`; Timor-Leste = Portuguese green `#6FA474`; Malaya, Singapore, Brunei, Sabah/Sarawak, Myanmar, India, Bangladesh, Sri Lanka, Solomons = British muted rose `#C97F88` (border lines between same-bloc units are NOT inked, so British India+Burma and Malaya read as one block); Vietnam+Laos+Cambodia = French blue `#6485BE`; Thailand = Siam lavender; Philippines/Guam = Spanish/US gold `#D9B55C`; PNG/Australia = tan `#C9A56F`; China grey-blue | Sabah/Sarawak/Brunei are today's polygons (1900: North Borneo Co., Brooke Raj, Brunei sultanate); Papua/PNG split at the modern 141E line (1900: Dutch / German / British New Guinea); Malaya/Singapore drawn as one British tint although the Straits Settlements, FMS and UMS were separate; Philippines tinted Spanish/US as one unit; no Pattani/Kedah detail |
| `wwii1942` | occupied territory (Indonesia, Philippines, Malaya, Singapore, Brunei, Sabah/Sarawak, Myanmar, Indochina, Timor, Guam/Palau/Micronesia) in a rose family (`#C96F6A #D58A6B #BE6482 #C98A52`, greedily chosen so touching territories differ); all borders drawn; Thailand lavender (ally), Australia tan, India British rose, China sage, Taiwan/Japan/Korea Japanese tint | the real 1942 front (e.g. Allied Papua, Burma-India line) is not drawn; occupied territory = the whole modern country |

Recolour during the power-up (any era): `opts.recolor = {indonesia:'#E3283A'}` or per region `{sumatra:'#E3283A', java:'#E3283A'}` is a HARD swap (never a glow/blur); a number 0..1 blends the base toward `opts.recolorTo` (default vivid red `#E3283A`);
`opts.highlight` is applied after `recolor`; aliases: `indonesia`/`hero` (7 island groups), `malaysia` (malaya + sabah_sarawak), `all`.
`opts.blooms = [{region:'malaya', x, y, r, color}]` paints a hard-edged disc clipped to one region (the reference's 10 px green bloom before a territory swap).
