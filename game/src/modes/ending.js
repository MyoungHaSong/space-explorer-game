// The end of a survey: victory at the Choir Gate, or loss to the Tide, the void or fuel.
// Shows the route flown, the survey's numbers and its score, and offers a new survey.

import { createBackdrop, drawBackdrop } from '../render/space-backdrop.js';
import { drawGate, drawStar } from '../render/planet-painter.js';
import { drawMoth } from '../render/craft-art.js';
import { drawCoreSlots } from '../render/hud.js';
import { UI, setFont, shadowText, panel, button } from '../render/draw-kit.js';
import { SECTOR_W, SECTOR_H, tideFrontX, STAR_CLASSES } from '../world/sector.js';
import { surveyScore } from '../world/survey.js';

export function createEndingMode(game) {
  const survey = game.survey;
  const ending = survey.ending;
  const win = ending.kind === 'victory';
  const mode = { name: 'ending', time: 0, backdrop: createBackdrop(survey.seed + 3, { palette: win ? [[40, 160, 150], [120, 80, 220]] : [[120, 110, 160], [60, 50, 90]] }) };
  if (win) game.audio.victory(); else game.audio.defeat();
  game.audio.thrust(0);

  const restart = () => game.newSurvey((survey.seed * 7 + 13) % 99991);

  mode.update = (dt) => {
    mode.time += dt;
    if (game.input.hit('r', 'Enter')) restart();
  };

  mode.draw = (ctx) => {
    const { w, h, s } = game;
    const t = mode.time;
    drawBackdrop(ctx, mode.backdrop, t * 6, 0, w, h, t);
    if (win) {
      drawGate(ctx, w * 0.25, h * 0.48, 120 * s, t, true);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + t * 0.1;
        ctx.strokeStyle = `rgba(160,255,230,${0.08 + 0.06 * Math.sin(t * 2 + i)})`;
        ctx.lineWidth = 10 * s;
        ctx.beginPath();
        ctx.moveTo(w * 0.25, h * 0.48);
        ctx.lineTo(w * 0.25 + Math.cos(a) * w, h * 0.48 + Math.sin(a) * w);
        ctx.stroke();
      }
      ctx.restore();
      drawMoth(ctx, w * 0.25 - 200 * s + Math.min(1, t / 6) * 180 * s, h * 0.48 + 90 * s - Math.min(1, t / 6) * 80 * s, -0.4, 2.4 * s, t, 0.8, 1);
    } else {
      drawStar(ctx, w * 0.18, h * 0.3, 40 * s, [230, 225, 255], t);
      const fog = ctx.createLinearGradient(0, 0, w * 0.6, 0);
      fog.addColorStop(0, 'rgba(235,230,255,0.75)');
      fog.addColorStop(1, 'rgba(235,230,255,0)');
      ctx.fillStyle = fog;
      ctx.fillRect(0, 0, w, h);
      drawMoth(ctx, w * 0.28 + Math.sin(t * 0.3) * 20 * s, h * 0.55, t * 0.15, 2.4 * s, t, 0, 0);
    }

    const px = w * 0.5, pw = w * 0.46, py = 60 * s;
    setFont(ctx, 40 * s, 900);
    ctx.textAlign = 'left';
    shadowText(ctx, ending.title, px, py + 30 * s, win ? '#7fffe0' : UI.tide, 16);
    setFont(ctx, 16 * s, 600);
    shadowText(ctx, ending.text, px, py + 60 * s, UI.text);

    const st = survey.stats;
    panel(ctx, px, py + 84 * s, pw, 178 * s, { title: 'SURVEY RECORD', titleSize: 13 * s });
    const rows = [
      ['Days in the Reach', Math.floor(survey.day)],
      ['Jumps flown', `${st.jumps} (${st.distance} ly)`],
      ['Worlds surveyed', survey.codexPlanets.length],
      ['Samples and salvage', st.samples],
      ['Choir inscriptions', survey.fragments.length],
      ['Survey marks banked', `⟡${survey.credits}`],
    ];
    rows.forEach(([k, v], i) => {
      const y = py + 130 * s + i * 21 * s;
      setFont(ctx, 14 * s, 600);
      ctx.textAlign = 'left';
      ctx.fillStyle = UI.textDim;
      ctx.fillText(k, px + 16 * s, y);
      setFont(ctx, 15 * s, 700, true);
      ctx.textAlign = 'right';
      ctx.fillStyle = UI.text;
      ctx.fillText(String(v), px + pw - 16 * s, y);
    });
    setFont(ctx, 13 * s, 700);
    ctx.textAlign = 'left';
    ctx.fillStyle = UI.textDim;
    ctx.fillText('ECHO CORES', px + 16 * s, py + 288 * s);
    drawCoreSlots(ctx, px + 130 * s, py + 284 * s, survey.coresHeld.length, s * 1.2, t);
    setFont(ctx, 30 * s, 900, true);
    ctx.textAlign = 'right';
    shadowText(ctx, `SCORE ${surveyScore(survey)}`, px + pw, py + 296 * s, UI.amber, 12);

    // Route flown, on a small chart.
    const my = py + 318 * s, mh = Math.min(h - my - 80 * s, pw * SECTOR_H / SECTOR_W);
    const k = mh / SECTOR_H, mw = SECTOR_W * k;
    panel(ctx, px, my, mw, mh, {});
    const front = tideFrontX(survey.day);
    if (front > 0) {
      ctx.fillStyle = 'rgba(233,226,255,0.25)';
      ctx.fillRect(px, my, Math.min(mw, front * k), mh);
    }
    for (const star of survey.sector.stars) {
      if (star.known < 1 && star.special !== 'gate') continue;
      ctx.fillStyle = star.special === 'gate' ? '#7fffe0' : `rgba(${STAR_CLASSES[star.cls].color.join(',')},0.8)`;
      ctx.fillRect(px + star.x * k - 1.5, my + star.y * k - 1.5, 3, 3);
    }
    ctx.strokeStyle = UI.amber;
    ctx.lineWidth = 2;
    ctx.beginPath();
    survey.route.forEach((id, i) => {
      const star = survey.sector.stars[id];
      if (i) ctx.lineTo(px + star.x * k, my + star.y * k); else ctx.moveTo(px + star.x * k, my + star.y * k);
    });
    ctx.stroke();

    if (button(ctx, game.input, px, h - 66 * s, 260 * s, 44 * s, 'NEW SURVEY  (R)', { color: UI.teal })) restart();
  };

  return mode;
}
