// Scene constants and per-frame drawing. Must also run in a browser,
// so no Node imports here.
import { clear } from './buffer.js';

export const WIDTH = 1280, HEIGHT = 720, FPS = 30, FRAMES = 900;

export function renderFrame(buf, frame) {
  // Placeholder for this ticket: a solid-colour background.
  // Later tickets replace the body.
  clear(buf, 24, 32, 64);
}