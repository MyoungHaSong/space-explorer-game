// Field notes: one or two sentences the survey officer writes about each world, built from
// its kind and features so every codex entry reads as a place, not a row of tags.

import { createRng, hashSeed } from '../core/random.js';

const OPENINGS = {
  rocky: ['Cratered grey plains under a hard black sky.', 'A dead stone world, its craters older than the Choir.', 'Shattered regolith and long knife-edged shadows.'],
  desert: ['Wind-carved dunes that never stop walking.', 'Amber sand seas; the dunes sing faintly at dusk.', 'A dry world of ochre ripples and dust devils.'],
  ice: ['Blue shelf ice cracked into a thousand plates.', 'A frozen world; the glaciers creak like old hulls.', 'White plains veined with frozen meltwater.'],
  lava: ['A crust that glows through its own cracks.', 'Rivers of rock still molten from the planet\'s youth.', 'Black glass plains split by orange seams.'],
  ocean: ['Shallow green seas strung with island chains.', 'Archipelagos under a soft blue haze.', 'Tidal flats that flood and drain twice a day.'],
  verdant: ['Lantern-moss covers the valleys and glows at night.', 'Quiet hills under luminous moss; the air hums.', 'A garden world gone wild, lit from the ground up.'],
  toxic: ['Yellow acid haze over sulphur flats.', 'A caustic sky that eats paint in hours.', 'Bright poisonous lakes in a fog of chlorine.'],
  gas: ['Banded storms wider than most worlds.', 'A slow giant; its upper air is rich with fuel.', 'Cloud belts turning in amber and cream.'],
};

const NOTES = {
  minerals: 'Ore glints in the scans; samples would sell well at a Lamp Station.',
  volatiles: 'Volatile ice near the surface: a rover can refill the tanks here.',
  ruins: 'Choir stonework stands half-buried. Inscriptions point the way to an Echo Core.',
  probe: 'A survey probe crashed here; its salvage can patch the hull.',
  life: 'Something alive answers the scan with a slow green pulse.',
  storms: 'Storms scour the ground; rover air runs out faster.',
  vents: 'Magma vents scorch anything that drives too close.',
  deuterium: 'Skim the upper air below the dashed ring to refuel.',
  core: 'The resonance is overwhelming. An Echo Core lies below.',
};

/** The officer's note on a world: a deterministic opening line plus its most telling feature. */
export function fieldNote(planet) {
  const rng = createRng(hashSeed(planet.seed, 31));
  const opening = rng.pick(OPENINGS[planet.kind]);
  const lead = planet.features.find((f) => f === 'core') ?? planet.features.find((f) => f === 'ruins') ?? planet.features[0];
  return lead ? `${opening} ${NOTES[lead]}` : opening;
}
