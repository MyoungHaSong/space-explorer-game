// Lamp Station: spend survey marks on fuel, repairs, upgrades and the lamp-keeper's rumours.

import { createBackdrop, drawBackdrop } from '../render/space-backdrop.js';
import { drawStation, drawMoth } from '../render/craft-art.js';
import { drawStatusPanel, drawDiscoveryLog, drawToast, updateToast, makeToast, ageLog } from '../render/hud.js';
import { UI, setFont, shadowText, panel, button } from '../render/draw-kit.js';
import { UPGRADES, stats, currentStar, upgradeCost, buyUpgrade, buyFuel, buyRepair, addLog, FUEL_PRICE, HULL_PRICE } from '../world/survey.js';
import { dist } from '../core/random.js';

const RUMOR_PRICE = 70;

export function createOutpostMode(game, opts) {
  const survey = game.survey;
  const star = currentStar(survey);
  const mode = {
    name: 'outpost',
    time: 0,
    toast: makeToast(`DOCKED: ${opts.station.name.toUpperCase()}`, 'The lamp-keepers trade for survey marks', UI.amber, 3),
    backdrop: createBackdrop(star.seed + 1),
  };

  function rumorTarget() {
    let best = null, bestD = Infinity;
    for (const core of survey.sector.cores) {
      if (core.found || core.pinpointed) continue;
      const s = survey.sector.stars[core.starId];
      const d = dist(star.x, star.y, s.x, s.y);
      if (d < bestD) { bestD = d; best = core; }
    }
    return best;
  }

  function undock() {
    game.setMode('flight', { from: { kind: 'station', body: opts.station } });
  }

  mode.update = (dt) => {
    mode.time += dt;
    mode.toast = updateToast(mode.toast, dt);
    ageLog(survey, dt);
    if (game.input.hit('Escape', 'u', 'l')) undock();
  };

  mode.draw = (ctx) => {
    const { w, h, s } = game;
    const input = game.input;
    const st = stats(survey);
    drawBackdrop(ctx, mode.backdrop, mode.time * 8, 0, w, h, mode.time);
    drawStation(ctx, w * 0.2, h * 0.58, 4.2 * s, mode.time);
    // Moored off the ring's upper right, nose toward the hub.
    const mx = w * 0.2 + 175 * s, my = h * 0.58 - 205 * s;
    drawMoth(ctx, mx, my, Math.atan2(h * 0.58 - my, w * 0.2 - mx), 2.6 * s, mode.time, 0, 0.3);
    drawStatusPanel(ctx, survey, s, mode.time);

    const px = w * 0.42, py = 80 * s, pw = Math.min(700 * s, w - px - 20 * s);
    setFont(ctx, 26 * s, 800);
    ctx.textAlign = 'left';
    shadowText(ctx, opts.station.name.toUpperCase(), px, 50 * s, UI.amber, 10);
    setFont(ctx, 14 * s, 600);
    shadowText(ctx, `Lamp-keepers' exchange · you hold ⟡${survey.credits} survey marks`, px, 70 * s, UI.textDim);

    panel(ctx, px, py, pw, 116 * s, { title: 'SERVICES', titleSize: 13 * s });
    const needFuel = Math.floor(st.fuelMax - survey.fuel), needHull = Math.floor(st.hullMax - survey.hull);
    const bw = (pw - 42 * s) / 2;
    if (button(ctx, input, px + 14 * s, py + 40 * s, bw, 40 * s, needFuel ? `REFUEL ${needFuel} u  ·  ⟡${needFuel * FUEL_PRICE}` : 'TANKS FULL', { enabled: needFuel > 0 && survey.credits >= FUEL_PRICE, color: '#ffb347' })) {
      const n = buyFuel(survey);
      if (n) { addLog(survey, 'fuel', `Bought ${n} fuel at ${star.name}`, -n * FUEL_PRICE); game.audio.pickup(); }
    }
    if (button(ctx, input, px + 28 * s + bw, py + 40 * s, bw, 40 * s, needHull ? `REPAIR ${needHull} hull  ·  ⟡${needHull * HULL_PRICE}` : 'HULL SOUND', { enabled: needHull > 0 && survey.credits >= HULL_PRICE, color: '#ff9aa6' })) {
      const n = buyRepair(survey);
      if (n) { addLog(survey, 'upgrade', `Repaired ${n} hull at ${star.name}`, -n * HULL_PRICE); game.audio.pickup(); }
    }
    setFont(ctx, 12 * s, 600);
    ctx.textAlign = 'left';
    ctx.fillStyle = UI.textDim;
    ctx.fillText('Prices: fuel ⟡2 a unit, hull ⟡2 a point. Buys what your marks cover.', px + 14 * s, py + 100 * s);

    const uy = py + 128 * s;
    const keys = Object.keys(UPGRADES);
    const rowH = 50 * s;
    panel(ctx, px, uy, pw, 44 * s + keys.length * rowH, { title: 'SHIPWRIGHT', titleSize: 13 * s });
    keys.forEach((key, i) => {
      const u = UPGRADES[key];
      const lvl = survey.upgrades[key];
      const cost = upgradeCost(survey, key);
      const ry = uy + 40 * s + i * rowH;
      setFont(ctx, 16 * s, 700);
      ctx.textAlign = 'left';
      ctx.fillStyle = UI.text;
      ctx.fillText(u.label, px + 16 * s, ry + 20 * s);
      setFont(ctx, 12 * s, 600);
      ctx.fillStyle = UI.textDim;
      ctx.fillText(u.effect, px + 16 * s, ry + 38 * s);
      for (let k = 0; k < u.costs.length; k++) {
        ctx.fillStyle = k < lvl ? UI.amber : 'rgba(255,196,107,0.18)';
        ctx.fillRect(px + pw * 0.5 + k * 18 * s, ry + 14 * s, 12 * s, 12 * s);
      }
      const label = cost === null ? 'MAXED' : `BUY  ⟡${cost}`;
      if (button(ctx, input, px + pw - 150 * s, ry + 6 * s, 136 * s, 34 * s, label, { enabled: cost !== null && survey.credits >= cost, color: UI.amber, size: 14 * s })) {
        if (buyUpgrade(survey, key)) {
          game.audio.discovery(false);
          mode.toast = makeToast(`${u.label.toUpperCase()} MK ${survey.upgrades[key]} INSTALLED`, u.effect, UI.amber, 3);
        }
      }
    });

    const ry = uy + 56 * s + keys.length * rowH;
    const target = rumorTarget();
    panel(ctx, px, ry, pw, 64 * s, { fill: 'rgba(24,14,44,0.8)', edge: UI.violet });
    setFont(ctx, 14 * s, 700);
    ctx.textAlign = 'left';
    ctx.fillStyle = UI.violet;
    ctx.fillText("Lamp-keeper's rumour", px + 16 * s, ry + 26 * s);
    setFont(ctx, 12 * s, 600);
    ctx.fillStyle = UI.textDim;
    ctx.fillText(target ? 'Marks the nearest unlocated Echo Core on your chart.' : 'Every Echo Core is already located.', px + 16 * s, ry + 46 * s);
    if (button(ctx, input, px + pw - 150 * s, ry + 14 * s, 136 * s, 36 * s, `LISTEN  ⟡${RUMOR_PRICE}`, { enabled: !!target && survey.credits >= RUMOR_PRICE, color: UI.violet, size: 14 * s })) {
      survey.credits -= RUMOR_PRICE;
      target.pinpointed = true;
      const cs = survey.sector.stars[target.starId];
      if (cs.known < 1) cs.known = 1;
      addLog(survey, 'ruins', `Rumour: an Echo Core rests at ${cs.name}`, -RUMOR_PRICE);
      mode.toast = makeToast('ECHO CORE LOCATED', `The keepers point you to ${cs.name}`, UI.violet, 4);
      game.audio.discovery(true);
    }

    if (button(ctx, input, px, h - 60 * s, 220 * s, 42 * s, 'UNDOCK  (Esc)', { color: UI.teal })) undock();
    drawDiscoveryLog(ctx, survey, 14 * s, h - 14 * s - (40 + 24 * 6) * s, Math.min(px - 40 * s, 400 * s), 6, s);
    // The banner sits beside the undock button, not over it.
    const tx0 = px + 236 * s, tx1 = w - 14 * s;
    drawToast(ctx, mode.toast, w, h, s, { cx: (tx0 + tx1) / 2, width: tx1 - tx0, bottom: 14 * s });
  };

  return mode;
}
