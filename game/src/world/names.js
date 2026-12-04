// Procedural names for stars, worlds and relics of the Lantern Reach.

const ONSETS = ['v', 'th', 'k', 'm', 'r', 's', 'l', 'n', 'd', 'h', 'z', 'b', 'c', 't', 'sh', 'dr', 'gr', 'v', 'or', 'el'];
const VOWELS = ['a', 'e', 'i', 'o', 'u', 'a', 'e', 'o', 'ai', 'au', 'ei'];
const CODAS = ['', '', '', 'n', 'r', 'l', 's', 'th', 'x', 'm', 'nd', 'ra', 'ss'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** A pronounceable two- or three-syllable word. */
export function makeWord(rng, syllables = rng.chance(0.7) ? 2 : 3) {
  let w = '';
  for (let i = 0; i < syllables; i++) {
    w += rng.pick(ONSETS) + rng.pick(VOWELS);
    if (i === syllables - 1 || rng.chance(0.2)) w += rng.pick(CODAS);
  }
  w = w.replace(/(.)\1\1/g, '$1$1').replace(/^(or|el)(?=[aeiou])/, 'm');
  return capital(w.length > 9 ? w.slice(0, 9) : w);
}

/** A star's catalogue name: a word, sometimes with a survey prefix or Greek-style suffix. */
export function makeStarName(rng) {
  const base = makeWord(rng);
  const roll = rng.next();
  if (roll < 0.18) return `${base} ${rng.pick(['Prime', 'Minor', 'Deep', 'Far'])}`;
  if (roll < 0.3) return `${rng.pick(['LR', 'TX', 'MO'])}-${rng.int(100, 999)} ${base}`;
  return base;
}

/** A planet's name: its star's name and orbit numeral, or a surveyor's nickname for odd worlds. */
export function makePlanetName(rng, starName, index, type) {
  if (rng.chance(0.28)) {
    const nick = {
      gas: ['Old Thunder', 'Banded Mother', 'The Furnace Eye', 'Slow Storm'],
      ice: ['Glasshold', 'The Pale Shelf', 'Winterlamp'],
      lava: ['Cinderwake', 'The Open Wound', 'Kiln'],
      desert: ['Saltreach', 'Ochre Hollow', 'Dustmother'],
      ocean: ['Deepcall', 'The Drowned Bell', 'Tidewell'],
      verdant: ['Mossgarden', 'Lantern Grove', 'Softlight'],
      toxic: ['Sourmist', 'Yellowveil', 'The Green Lung'],
      rocky: ['Anvil', 'Cairn', 'Greystone'],
    }[type] ?? ['Waypoint'];
    return `${rng.pick(nick)} (${starName} ${ROMAN[index] ?? index + 1})`;
  }
  return `${starName} ${ROMAN[index] ?? index + 1}`;
}

/** The name of a derelict or relic found in a system. */
export function makeDerelictName(rng) {
  const ships = ['Hesper', 'Quill', 'Low Lantern', 'Saint Odile', 'Margin', 'Thistle', 'Unwound', 'Carrow'];
  return `${rng.pick(['Wreck of the', 'Hulk of the', 'Drifting'])} ${rng.pick(ships)}`;
}
