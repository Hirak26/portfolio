// The operator's picture of the station: the channel and its bar screen, the
// wet well and its level, the two pumps and the rising main. Drawn from what
// the plant is really doing, so a visitor can see the well when the
// controller cannot.

import { STATION } from './station';

export interface MimicState {
  level: number;
  /** What the transmitter is telling the controller. */
  reported: number;
  inflow: number;
  speeds: readonly [number, number];
  faults: readonly [boolean, boolean];
  blind: number;
  raking: boolean;
  float: boolean;
  spilling: boolean;
}

/** Phases that move in real time while things run, kept between frames. */
export interface Motion {
  spin: [number, number];
  flow: number;
  rake: number;
  fall: number;
}

export const still = (): Motion => ({ spin: [0, 0], flow: 0, rake: 0, fall: 0 });

const INK = {
  vellum: '#f4ecd8',
  faint: 'rgba(199,178,135,0.6)',
  rule: 'rgba(184,146,90,0.45)',
  stone: 'rgba(184,146,90,0.16)',
  brass: '#dcc089',
  frost: '#9ccde3',
  water: 'rgba(156,205,227,0.26)',
  ember: '#e0672c',
};

export function advance(motion: Motion, state: MimicState, seconds: number): void {
  motion.spin[0] += state.speeds[0] * seconds * 7;
  motion.spin[1] += state.speeds[1] * seconds * 7;
  motion.flow += seconds;
  motion.fall += seconds * Math.min(2.2, 0.5 + state.inflow / STATION.inflow / 2);
  motion.rake = state.raking ? (motion.rake + seconds / 2.4) % 1 : 0;
}

export function drawMimic(canvas: HTMLCanvasElement, state: MimicState, motion: Motion): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.font = '10px "JetBrains Mono Variable", ui-monospace, monospace';
  ctx.textBaseline = 'middle';
  ctx.lineCap = 'butt';

  // The well, in section.
  const wellLeft = width * 0.34;
  const wellRight = width * 0.76;
  const slab = height * 0.2;
  const floor = height * 0.93;
  const metre = (floor - height * 0.38) / STATION.overflow;
  const y = (level: number) => floor - level * metre;
  const invert = y(STATION.overflow) - 2;
  const channelTop = invert - height * 0.1;

  // Water in the well.
  ctx.fillStyle = INK.water;
  ctx.fillRect(wellLeft, y(state.level), wellRight - wellLeft, floor - y(state.level));
  ctx.strokeStyle = state.spilling ? INK.ember : INK.frost;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let x = wellLeft; x <= wellRight; x += 4) {
    const ripple = Math.sin(x * 0.21 + motion.flow * 3.1) * 0.9;
    if (x === wellLeft) ctx.moveTo(x, y(state.level) + ripple);
    else ctx.lineTo(x, y(state.level) + ripple);
  }
  ctx.stroke();

  // The channel, its water, and the fall into the well.
  const screenX = width * 0.17;
  const head = 3 + state.blind * (invert - channelTop - 5) * 0.75;
  const depth = Math.min(invert - channelTop - 2, 4 + (state.inflow / STATION.inflow) * 3);
  ctx.fillStyle = INK.water;
  ctx.fillRect(0, invert - depth - head, screenX, depth + head);
  ctx.fillRect(screenX, invert - depth, wellLeft - screenX, depth);
  if (state.inflow > 0.001) {
    ctx.strokeStyle = INK.frost;
    ctx.lineWidth = Math.min(4, 1 + state.inflow / STATION.inflow);
    ctx.setLineDash([5, 5]);
    ctx.lineDashOffset = -motion.fall * 26;
    ctx.beginPath();
    ctx.moveTo(wellLeft + 5, invert - depth / 2);
    ctx.lineTo(wellLeft + 5, Math.max(invert, y(state.level)));
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Masonry: the channel's floor and roof, the well's walls and floor, the slab over it.
  ctx.strokeStyle = INK.rule;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, invert);
  ctx.lineTo(wellLeft, invert);
  ctx.lineTo(wellLeft, floor);
  ctx.lineTo(wellRight, floor);
  ctx.lineTo(wellRight, slab);
  ctx.moveTo(0, channelTop);
  ctx.lineTo(wellLeft, channelTop);
  ctx.lineTo(wellLeft, slab);
  ctx.lineTo(wellRight + 6, slab);
  ctx.stroke();
  ctx.fillStyle = INK.stone;
  ctx.fillRect(0, invert, wellLeft, height - invert);
  ctx.fillRect(wellLeft, floor, width - wellLeft, height - floor);
  ctx.fillRect(wellRight, slab, width - wellRight, floor - slab);

  // The bar screen: leaning bars, the rags caught on them, and the rake climbing.
  const lean = 9;
  ctx.strokeStyle = INK.brass;
  ctx.lineWidth = 1;
  for (let bar = 0; bar < 4; bar++) {
    ctx.beginPath();
    ctx.moveTo(screenX - 5 + bar * 3, invert);
    ctx.lineTo(screenX - 5 + bar * 3 + lean, channelTop + 1);
    ctx.stroke();
  }
  ctx.fillStyle = INK.brass;
  const rags = Math.round(state.blind * 9);
  for (let rag = 0; rag < rags; rag++) {
    const up = (rag + 0.5) / 9;
    ctx.fillRect(screenX - 9 + up * lean - (rag % 2) * 2, invert - 3 - up * (invert - channelTop - 5), 3, 2);
  }
  if (state.raking) {
    const up = motion.rake;
    const rx = screenX - 8 + up * lean;
    const ry = invert - 2 - up * (invert - channelTop - 2);
    ctx.strokeStyle = INK.vellum;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rx - 5, ry);
    ctx.lineTo(rx + 9, ry);
    ctx.stroke();
  }
  ctx.fillStyle = state.raking ? INK.vellum : INK.faint;
  ctx.textAlign = 'center';
  ctx.fillText(state.raking ? 'RAKING' : 'SCREEN', screenX + 2, channelTop - 9);
  ctx.fillStyle = INK.faint;
  ctx.textAlign = 'left';
  ctx.fillText('from the city', 4, invert + 11);

  // The marks on the wall: where the pumps stop and start, and where the float rides.
  ctx.textAlign = 'left';
  const marks: [number, string][] = [
    [STATION.float, 'high'],
    [STATION.lag, 'both'],
    [STATION.lead, 'start'],
    [STATION.stop, 'stop'],
  ];
  for (const [level, word] of marks) {
    const alarm = level === STATION.float;
    ctx.strokeStyle = alarm ? INK.ember : INK.faint;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(wellLeft + 12, y(level));
    ctx.lineTo(wellRight + 5, y(level));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = alarm ? INK.ember : INK.faint;
    ctx.fillText(`${word} ${level.toFixed(1)}`, wellRight + 8, y(level));
  }

  // The float switch, on its tether.
  const floatX = wellRight - 12;
  ctx.strokeStyle = INK.faint;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(floatX, slab);
  ctx.lineTo(floatX, y(STATION.float) + (state.float ? -5 : 6));
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(floatX, y(STATION.float) + (state.float ? -8 : 9), 3.5, 0, Math.PI * 2);
  ctx.fillStyle = state.float ? INK.ember : 'rgba(18,13,9,0.9)';
  ctx.fill();
  ctx.strokeStyle = state.float ? INK.ember : INK.faint;
  ctx.stroke();

  // The pumps, their risers and the main.
  const main = height * 0.09;
  const pumpY = floor - 13;
  [0.36, 0.62].forEach((along, i) => {
    const x = wellLeft + (wellRight - wellLeft) * along;
    const speed = state.speeds[i] as number;
    const fault = state.faults[i] as boolean;
    const colour = fault ? INK.ember : speed > 0.05 ? INK.vellum : INK.faint;

    // Riser.
    ctx.strokeStyle = speed > 0.05 ? INK.frost : INK.rule;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, pumpY - 9);
    ctx.lineTo(x, main);
    ctx.stroke();
    if (speed > 0.05) {
      ctx.strokeStyle = 'rgba(11,8,6,0.75)';
      ctx.lineWidth = 3;
      ctx.setLineDash([3, 7]);
      ctx.lineDashOffset = motion.flow * 30 * speed;
      ctx.beginPath();
      ctx.moveTo(x, pumpY - 9);
      ctx.lineTo(x, main);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // The pump: a casing, and an impeller that turns.
    ctx.beginPath();
    ctx.arc(x, pumpY, 9, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(18,13,9,0.95)';
    ctx.fill();
    ctx.strokeStyle = colour;
    ctx.lineWidth = fault ? 2 : 1.4;
    ctx.stroke();
    ctx.lineWidth = 1.2;
    for (let vane = 0; vane < 3; vane++) {
      const angle = (motion.spin[i] as number) + (vane * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(x, pumpY);
      ctx.lineTo(x + Math.cos(angle) * 6.5, pumpY + Math.sin(angle) * 6.5);
      ctx.stroke();
    }
    // Named to the outside of each, so that neither label crosses the other's riser.
    ctx.fillStyle = colour;
    ctx.textAlign = i === 0 ? 'right' : 'left';
    const beside = x + (i === 0 ? -13 : 13);
    ctx.fillText(`P${i + 1}`, beside, pumpY - 7);
    ctx.fillText(fault ? 'FAULT' : speed > 0.05 ? 'RUN' : 'stop', beside, pumpY + 5);
  });
  const anyFlow = state.speeds[0] > 0.05 || state.speeds[1] > 0.05;
  const firstRiser = wellLeft + (wellRight - wellLeft) * 0.36;
  ctx.strokeStyle = anyFlow ? INK.frost : INK.rule;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(firstRiser, main);
  ctx.lineTo(width, main);
  ctx.stroke();
  if (anyFlow) {
    ctx.strokeStyle = 'rgba(11,8,6,0.75)';
    ctx.setLineDash([3, 7]);
    ctx.lineDashOffset = -motion.flow * 30;
    ctx.beginPath();
    ctx.moveTo(firstRiser, main);
    ctx.lineTo(width, main);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.fillStyle = INK.faint;
  ctx.textAlign = 'right';
  ctx.fillText('to the works', width - 4, main + 11);

  // What the transmitter says, set beside what the eye can see.
  const lying = Math.abs(state.reported - state.level) > 0.1;
  ctx.textAlign = 'left';
  ctx.fillStyle = lying ? INK.ember : INK.vellum;
  ctx.fillText(`LT101 ${state.reported.toFixed(2)} m`, wellLeft + 12, slab + 12);
  if (state.spilling) {
    ctx.fillStyle = INK.ember;
    ctx.fillText('THE WELL IS SPILLING', wellLeft + 12, slab + 26);
  }
}
