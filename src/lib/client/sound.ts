'use client';

/**
 * Office sound, synthesized: no audio files. Off until the person turns it on
 * (browsers block audio before a gesture anyway), and always quiet.
 */
let ctx: AudioContext | null = null;
let enabled = false;

export function setSound(on: boolean) {
  enabled = on;
  if (on && !ctx) ctx = new AudioContext();
  if (on) void ctx?.resume();
}

function noiseBurst(durationMs: number, freq: number, gain: number, when = 0) {
  if (!enabled || !ctx) return;
  const len = Math.floor((ctx.sampleRate * durationMs) / 1000);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  bp.Q.value = 1.4;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(bp).connect(g).connect(ctx.destination);
  src.start(ctx.currentTime + when);
}

let lastKey = 0;
/** A keyboard tick, at most every 45ms however fast text arrives. */
export function keyTick() {
  const now = performance.now();
  if (now - lastKey < 45) return;
  lastKey = now;
  noiseBurst(14, 2400 + Math.random() * 1600, 0.05);
}

/** A CRT powering on: the degauss thunk and a rising whine. */
export function powerOn() {
  if (!enabled || !ctx) return;
  noiseBurst(220, 120, 0.25);
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(9000, ctx.currentTime);
  o.frequency.linearRampToValueAtTime(15600, ctx.currentTime + 0.6);
  g.gain.setValueAtTime(0.0001, ctx.currentTime);
  g.gain.linearRampToValueAtTime(0.012, ctx.currentTime + 0.1);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 1.4);
  o.connect(g).connect(ctx.destination);
  o.start();
  o.stop(ctx.currentTime + 1.5);
}

/** A dot-matrix head crossing the page, one pass per line. */
export function printLine() {
  for (let i = 0; i < 14; i++) noiseBurst(9, 1800 + (i % 3) * 400, 0.07, i * 0.022);
}
