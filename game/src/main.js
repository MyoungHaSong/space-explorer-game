// Pale Tide: boot, the frame loop and the switch between modes (title, flight, chart,
// surface, outpost, codex, ending). Each mode owns its update and draw.

// The modules are fetched side by side at boot (the screenshot stager only when a shot is asked for).
const [{ createInput }, { createAudio }, { createSurvey }, ...modeModules] = await Promise.all([
  import('./core/input.js'),
  import('./core/audio.js'),
  import('./world/survey.js'),
  import('./modes/title.js'),
  import('./modes/flight.js'),
  import('./modes/chart.js'),
  import('./modes/surface.js'),
  import('./modes/outpost.js'),
  import('./modes/codex.js'),
  import('./modes/ending.js'),
]);
const [title, flight, chart, surface, outpost, codex, ending] = modeModules;

const MODE_FACTORIES = {
  title: title.createTitleMode,
  flight: flight.createFlightMode,
  chart: chart.createChartMode,
  surface: surface.createSurfaceMode,
  outpost: outpost.createOutpostMode,
  codex: codex.createCodexMode,
  ending: ending.createEndingMode,
};

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const params = new URLSearchParams(location.search);

const game = {
  w: 1280,
  h: 800,
  s: 1,
  input: createInput(canvas),
  audio: createAudio(),
  survey: null,
  mode: null,
  shake: 0,
  paused: false,
  /** Screenshot scenes: once this returns true the simulation holds still on that frame. */
  freezeWhen: null,
  frozen: false,
  /** Starts a new survey of the Reach from a seed. */
  newSurvey(seed) {
    game.survey = createSurvey(seed);
    game.setMode('flight', { arrival: 'launch' });
  },
  /** Switches to a named mode; a mode passed as `resume` is restored as it was. */
  setMode(name, opts = {}) {
    game.mode = opts.resume ?? MODE_FACTORIES[name](game, opts);
    status.textContent = `${game.mode.name}${game.survey ? ` — day ${Math.floor(game.survey.day)}, fuel ${Math.floor(game.survey.fuel)}` : ''}`;
  },
};

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  game.w = window.innerWidth;
  game.h = window.innerHeight;
  canvas.width = Math.round(game.w * dpr);
  canvas.height = Math.round(game.h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  game.s = Math.max(0.7, Math.min(1.5, Math.min(game.w / 1280, game.h / 800)));
}
window.addEventListener('resize', resize);
resize();

const wake = () => game.audio.start();
window.addEventListener('keydown', wake, { once: true });
window.addEventListener('mousedown', wake, { once: true });

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  // The first rAF timestamp can precede the time taken at load: never step backwards.
  // A screenshot scene steps a fixed 1/60 s a frame, so its frames do not depend on the machine.
  const dt = shot ? 1 / 60 : Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = Math.max(last, now);
  if (game.input.hit('p', 'Escape') && game.mode.name !== 'title') game.paused = !game.paused;
  if (game.input.hit('n')) game.audio.toggleMute();
  if (!game.paused && !game.frozen) {
    game.mode.update(dt);
    game.shake = Math.max(0, game.shake - dt * 30);
    if (game.freezeWhen?.()) game.frozen = true;
  }
  game.audio.tick();
  ctx.setTransform(Math.min(2, window.devicePixelRatio || 1), 0, 0, Math.min(2, window.devicePixelRatio || 1), 0, 0);
  game.mode.draw(ctx);
  if (game.paused) drawPause();
  game.input.endFrame();
}

function drawPause() {
  ctx.fillStyle = 'rgba(4,6,18,0.6)';
  ctx.fillRect(0, 0, game.w, game.h);
  ctx.fillStyle = '#ffc46b';
  ctx.textAlign = 'center';
  ctx.font = `800 ${Math.round(34 * game.s)}px "Trebuchet MS", "DejaVu Sans", sans-serif`;
  ctx.fillText('PAUSED', game.w / 2, game.h / 2);
  ctx.font = `600 ${Math.round(15 * game.s)}px "Trebuchet MS", "DejaVu Sans", sans-serif`;
  ctx.fillStyle = '#eef2ff';
  ctx.fillText('P or Esc to resume  ·  N mutes sound', game.w / 2, game.h / 2 + 32 * game.s);
}

const seed = Number(params.get('seed')) || (Date.now() % 100000);
const shot = params.get('shot');
if (shot) {
  const { stageScreenshot } = await import('./shots.js');
  stageScreenshot(game, shot, seed);
} else game.setMode('title', { seed });
window.paleTide = game;
requestAnimationFrame(frame);
