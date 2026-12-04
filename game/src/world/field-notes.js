// Field notes: one or two sentences the survey officer writes about each world, built from
// its kind, its orbit and its features so every codex entry reads as a place, not a row of tags.
// Sibling worlds of one kind take different openings, and every feature has several phrasings,
// so a page of the codex rarely repeats a sentence.

import { createRng, hashSeed } from '../core/random.js';

const OPENINGS = {
  rocky: [
    'Cratered grey plains under a hard black sky.',
    'A dead stone world, its craters older than the Choir.',
    'Shattered regolith and long knife-edged shadows.',
    'Basalt mesas worn round by a billion years of meteor rain.',
    'A cold cinder; footprints here would outlast the Reach.',
    'Grey dust so fine it hangs above the ground for hours.',
  ],
  desert: [
    'Wind-carved dunes that never stop walking.',
    'Amber sand seas; the dunes sing faintly at dusk.',
    'A dry world of ochre ripples and dust devils.',
    'Salt pans glare white between rust-red ridges.',
    'Sandstone arches stand where rivers ran an age ago.',
    'Copper dunes, and a wind that writes over every track.',
  ],
  ice: [
    'Blue shelf ice cracked into a thousand plates.',
    'A frozen world; the glaciers creak like old hulls.',
    'White plains veined with frozen meltwater.',
    'Frost geysers plume a kilometre high at noon.',
    'Snow the colour of milk glass over a buried sea.',
    'Pressure ridges run to the horizon like frozen surf.',
  ],
  lava: [
    'A crust that glows through its own cracks.',
    'Rivers of rock still molten from the planet\'s youth.',
    'Black glass plains split by orange seams.',
    'The night side shines red; the ground never cools.',
    'Fire fountains and slag fields, ash falling like snow.',
    'A young world, still bleeding heat into the dark.',
  ],
  ocean: [
    'Shallow green seas strung with island chains.',
    'Archipelagos under a soft blue haze.',
    'Tidal flats that flood and drain twice a day.',
    'One wide sea, broken by reefs of pale stone.',
    'Warm lagoons and sandbars that move with every tide.',
    'Rain falls into the sea here and never stops.',
  ],
  verdant: [
    'Lantern-moss covers the valleys and glows at night.',
    'Quiet hills under luminous moss; the air hums.',
    'A garden world gone wild, lit from the ground up.',
    'Moss forests taller than the Moth, breathing slow light.',
    'Green twilight even at noon; the ground is soft and warm.',
    'Spore drifts glitter over meadows of blue moss.',
  ],
  toxic: [
    'Yellow acid haze over sulphur flats.',
    'A caustic sky that eats paint in hours.',
    'Bright poisonous lakes in a fog of chlorine.',
    'Sulphur crusts crack like eggshell under the rover.',
    'Green clouds rain acid onto bleached stone.',
    'Brimstone vents paint the plains yellow and white.',
  ],
  gas: [
    'Banded storms wider than most worlds.',
    'A slow giant; its upper air is rich with fuel.',
    'Cloud belts turning in amber and cream.',
    'A storm eye the size of a moon stares out of the bands.',
    'Lightning walks between its cloud decks all day.',
    'A pale giant whose winds outrun the Moth.',
  ],
};

/** Openings for dune and rock worlds, matched to the landmark trait the scan shows from orbit. */
const TRAIT_OPENINGS = {
  desert: {
    caps: ['Dunes run up to white frost caps at both poles.', 'Amber sand seas between two caps of frost.', 'Copper dunes below polar frost that never melts.'],
    basalt: ['Black basalt plains break the amber dune seas.', 'Dunes drift over dark lava plains older than the Reach.', 'Salt-white dunes ringed by black volcanic flats.'],
    canyons: ['A canyon system cuts the dune seas in two.', 'Wind-carved dunes spill into deep red canyons.', 'Sandstone gorges where rivers ran an age ago.'],
  },
  rocky: {
    caps: ['Cratered grey plains under thin frost caps.', 'A dead stone world, frosted white at the poles.', 'Old craters, and frost that gathers at the poles.'],
    basalt: ['Dark basalt seas flood its oldest craters.', 'Grey highlands and black basalt lowlands.', 'Basalt mesas over plains of old dark lava.'],
    canyons: ['A rift valley splits the cratered crust.', 'Shattered regolith and canyons deep in shadow.', 'A cold cinder scored by one enormous rift.'],
  },
};

const NOTES = {
  minerals: [
    'Ore glints in the scans; samples would sell well at a Lamp Station.',
    'Rich seams of iridium near the surface: worth marks at any station.',
    'The rover drills found metal close under the dust.',
  ],
  volatiles: [
    'Volatile ice near the surface: a rover can refill the tanks here.',
    'Frozen volatiles lie in the shade; enough to top up the tanks.',
    'Ice pockets under the crust: fuel for the next jump.',
  ],
  ruins: [
    'Choir stonework stands half-buried. Inscriptions point the way to an Echo Core.',
    'Choir pillars ring a dry basin; their carvings name another star.',
    'A Choir hall, roof long gone, its walls still covered in verse.',
  ],
  probe: [
    'A survey probe crashed here; its salvage can patch the hull.',
    'An older survey lost a probe here. Its plating is still good.',
    'A beacon still blinks from a crashed probe; salvage for the hull.',
  ],
  life: [
    'Something alive answers the scan with a slow green pulse.',
    'The moss turns toward the scanner like flowers toward a sun.',
    'Life, quiet and luminous. The catalogue pays well for it.',
  ],
  storms: [
    'Storms scour the ground; rover air runs out faster.',
    'Dust storms roll in without warning; the rover burns air faster.',
    'Gales strip the ground bare; keep rover trips short.',
  ],
  vents: [
    'Magma vents scorch anything that drives too close.',
    'Vents spit fire across the plains; keep the rover clear.',
    'The ground breaks open in burning vents without warning.',
  ],
  deuterium: [
    'Skim the upper air below the dashed ring to refuel.',
    'Deuterium-rich upper air: skim it to fill the tanks.',
    'Its cloud tops are fuel for any ship that dares to skim them.',
  ],
  core: [
    'The resonance is overwhelming. An Echo Core lies below.',
    'The scanner sings back in the Choir\'s own key: an Echo Core.',
    'Every instrument hums the same note. An Echo Core is here.',
  ],
};

/** A clause from the world's place in its system, used when it has nothing to report. */
function orbitDetail(planet, rng) {
  if (planet.rings) return 'Its rings throw a striped shadow across the day side.';
  if (planet.angularSpeed < 0) return 'It circles against its siblings, a captured wanderer.';
  if (planet.index === 0) return rng.pick(['Its star fills a third of the sky.', 'It is scorched by its star at noon.']);
  return rng.pick(['Its star is only a bright point from here.', 'A long year: one orbit takes generations.', 'Nothing here has changed for an age.']);
}

/** The officer's note on a world: an opening line plus its most telling feature or its orbit. */
export function fieldNote(planet) {
  const rng = createRng(hashSeed(planet.seed, 31));
  const kinds = planet.trait ? TRAIT_OPENINGS[planet.kind][planet.trait] : OPENINGS[planet.kind];
  // Offset by the world's place in its system so neighbouring siblings never share an opening or a note.
  const opening = kinds[(rng.int(0, kinds.length - 1) + planet.index) % kinds.length];
  const lead = planet.features.find((f) => f === 'core') ?? planet.features.find((f) => f === 'ruins') ?? planet.features[0];
  if (!lead) return `${opening} ${orbitDetail(planet, rng)}`;
  const notes = NOTES[lead];
  return `${opening} ${notes[(rng.int(0, notes.length - 1) + planet.index) % notes.length]}`;
}
