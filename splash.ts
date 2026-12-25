/*
 * The opening: one gold line rises from the trunk, winds up into a tree and finishes by drawing the star.
 * Then the star opens like a curtain onto the real tree. Animated with anime.js (https://animejs.com, MIT).
 * This file is small and loads first, so the opening starts at once and plays while the 3D app downloads.
 * The app itself only starts once the logo is drawn (window.logoDrawn), so the drawing never stutters.
 */
import { animate, createDrawable, createTimeline, stagger } from 'animejs';

const MIN_MS = 3600;   // let the animation play
const DRAWN_MS = 2150; // the line, the star and the title are finished
const MAX_MS = 12000;  // never hold the app back longer than this

const splash = document.getElementById('splash');
const ready = new Promise<void>((done) => window.addEventListener('tree-ready', () => done(), { once: true }));
// the page styles come from another server, so the curtain waits for them (not the logo)
const styled = new Promise<void>((done) => ((window as any).styled ? done() : window.addEventListener('styled', () => done(), { once: true })));
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

if (splash) {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stopSparks = calm ? () => {} : play(splash);
  splash.classList.add('go');
  (window as any).logoDrawn = wait(calm ? 0 : DRAWN_MS);
  Promise.race([Promise.all([ready, styled, wait(calm ? 1500 : MIN_MS)]), wait(MAX_MS)]).then(() => leave(splash, calm, stopSparks));
}

import('./index.tsx');

function play(root: HTMLElement) {
  const line = root.querySelector<SVGPathElement>('#sp-line')!;
  const comet = root.querySelector<SVGGElement>('.comet')!;
  const canvas = root.querySelector('canvas')!;
  const dust = goldDust(canvas);

  const length = line.getTotalLength();
  const toScreen = (x: number, y: number) => new DOMPoint(x, y).matrixTransform(comet.ownerSVGElement!.getScreenCTM()!);
  const follow = (progress: number) => {
    const p = line.getPointAtLength(length * progress);
    comet.setAttribute('transform', `translate(${p.x} ${p.y})`);
    const s = toScreen(p.x, p.y);
    dust.trail(s.x, s.y);
  };
  const burst = () => {
    const s = toScreen(256, 98);
    dust.burst(s.x, s.y);
  };

  const drawing = { at: 0 };
  createTimeline({ defaults: { ease: 'outExpo' } })
    .add('#splash .glow', { opacity: [0, 1], duration: 700, ease: 'outSine' }, 0)
    .add(comet, { opacity: [0, 1], duration: 80 }, 0)
    .add(createDrawable(line), { draw: ['0 0', '0 1'], duration: 1700, ease: 'inOutSine' }, 0)
    .add(drawing, { at: [0, 1], duration: 1700, ease: 'inOutSine', onUpdate: () => follow(drawing.at) }, 0)
    // the photos swing in on their strings, the ornaments pop on behind the line
    .add('#splash .ball', { scale: [0, 1], duration: 600, delay: stagger(110), ease: 'outBack(2.4)' }, 750)
    .add('#splash .card', { scale: [0, 1], rotate: [-38, 0], duration: 1300, delay: stagger(170), ease: 'outElastic(1,.45)' }, 850)
    .add(comet, { opacity: 0, duration: 250 }, 1690)
    .call(burst, 1700)
    .add('#splash .flare', { scale: [0.2, 1], opacity: [0, 0.95, 0], duration: 1100 }, 1700)
    .add('#splash h1', { clipPath: ['inset(-30% 100% -40% -6%)', 'inset(-30% -6% -40% -6%)'], duration: 1100, ease: 'inOutSine' }, 1000)
    .add('#splash .load', { opacity: [0, 1], duration: 500 }, 2100);

  // afterwards the photos keep swaying gently
  root.querySelectorAll('.sway').forEach((card, i) => animate(card, { rotate: [-3.5, 3.5], duration: 1700 + i * 230, alternate: true, loop: true, ease: 'inOutSine' }));
  return dust.stop;
}

function leave(root: HTMLElement, calm: boolean, stopSparks: () => void) {
  const gone = () => {
    stopSparks();
    root.remove();
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#050505');
  };
  if (calm) {
    animate(root, { opacity: 0, duration: 500, ease: 'linear', onComplete: gone });
    return;
  }
  // a circle opens from the star until the whole screen shows the tree
  const star = root.querySelector('.star-spot')!.getBoundingClientRect();
  root.style.setProperty('--x', `${star.x + star.width / 2}px`);
  root.style.setProperty('--y', `${star.y + star.height / 2}px`);
  root.classList.add('open');
  const hole = { r: 0 };
  animate('#splash .stage', { scale: 1.25, duration: 1100, ease: 'inQuad' });
  animate(hole, {
    r: Math.hypot(window.innerWidth, window.innerHeight) * 1.05,
    duration: 1200,
    ease: 'inOutQuart',
    onUpdate: () => root.style.setProperty('--r', `${hole.r}px`),
    onComplete: gone,
  });
}

/** Gold dust behind the line, and a burst when the star is finished. */
function goldDust(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const resize = () => { canvas.width = window.innerWidth * scale; canvas.height = window.innerHeight * scale; };
  resize();
  window.addEventListener('resize', resize);
  type Spark = { x: number; y: number; vx: number; vy: number; life: number; size: number; pale: boolean };
  let sparks: Spark[] = [];
  let running = true;
  let last = performance.now();
  const add = (x: number, y: number, speed: number, life: number) => {
    const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
    sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.6 + Math.random() * 0.4), size: 0.8 + Math.random() * 1.8, pale: Math.random() < 0.4 });
  };
  const frame = (now: number) => {
    if (!running) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    sparks = sparks.filter((s) => (s.life -= dt) > 0);
    for (const s of sparks) {
      s.vx *= 1 - 1.8 * dt;
      s.vy = s.vy * (1 - 1.8 * dt) + 46 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      ctx.globalAlpha = Math.min(1, s.life * 1.6);
      ctx.fillStyle = s.pale ? '#fff6d8' : '#f5c757';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return {
    trail: (x: number, y: number) => { for (let i = 0; i < 2; i++) add(x, y, 34, 1); },
    burst: (x: number, y: number) => { for (let i = 0; i < 90; i++) add(x, y, 300, 1.5); },
    stop: () => { running = false; window.removeEventListener('resize', resize); },
  };
}
