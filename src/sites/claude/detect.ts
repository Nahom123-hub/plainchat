import type { Detection } from '../../core/types';
import { currentPlace } from './gate';
import { findDock, findGreeting, markDock } from './composer';
import { markOtherIcons, markSideIcons } from './icons';
import { markOverlays } from './overlays';
import { USER_TEXT } from './quick';
import { boxOf, chain, CONTROLS, Findings, near, type Scene } from './scene';
import { findPanels, findSide, markSide, paintBehind } from './shell';
import { findThread } from './thread';
import { widen } from './width';

function markGlyphs({ doc, found }: Scene): void {
  for (const el of doc.querySelectorAll('button span, a[href] span, button i, a[href] i, [role="button"] span, [role^="menuitem"] span')) {
    if (el.childElementCount > 0 || !el.hasChildNodes()) continue;
    const box = boxOf(el);
    if (box.width >= 12 && box.width <= 32 && near(box.width, box.height, 2)) found.part('glyph', el);
  }
}

export function* claudeSteps(doc: Document): Generator<void, Detection | null> {
  let place = currentPlace(doc);
  if (place === 'home' && doc.querySelector(`${USER_TEXT}, [data-pc-region="userMessage"]`)) place = 'chat';
  if (!place || !doc.body) return null;
  const { innerWidth: width, innerHeight: height } = doc.defaultView ?? window;
  const scene: Scene = { doc, found: new Findings(), width, height };
  const { found } = scene;
  const side = findSide(scene);
  const dock = place === 'page' ? null : findDock(scene, side && boxOf(side).width < width * 0.5 ? boxOf(side) : null);
  if (!side && !dock) return null;

  yield;
  markGlyphs(scene);
  const skip = new Set<Element>();
  if (side) {
    skip.add(side);
    markSide(scene, side);
    yield;
    markSideIcons(scene, side);
  }
  if (!dock) {
    if (side) paintBehind(scene, side, null, skip);
    return { view: 'claude-page', regions: found.regions, parts: found.parts };
  }

  const rect = boxOf(dock.box);
  for (const panel of findPanels(scene, dock.box)) skip.add(panel);
  skip.add(dock.box);
  yield;
  const thread = place === 'chat' ? yield* findThread(scene, dock.box, rect, skip) : { bubbles: [], answers: [] };
  yield;
  yield* markDock(scene, dock);
  yield;
  widen(scene, dock.box, rect.bottom);
  if (place === 'home') findGreeting(scene, dock);
  markOverlays(scene);
  yield;

  const first = thread.bubbles[0] ?? thread.answers[0];
  paintBehind(scene, dock.box, rect, skip);
  if (side) paintBehind(scene, side, null, skip);
  if (first) {
    paintBehind(scene, first, null, skip);
    const lane = [first, ...chain(first)].find((el) => boxOf(el).width >= 420);
    const start = thread.answers[0] ?? lane;
    if (start) widen(scene, start, 0);
    yield;
    markActions(scene, first, dock.box, rect);
  }
  yield;
  yield* markOtherIcons(scene, side, dock.box, place === 'home' && !doc.location.pathname.startsWith('/project'), skip);
  return { view: place === 'home' ? 'claude-home' : 'claude-chat', regions: found.regions, parts: found.parts };
}

export function detectClaude(doc: Document): Detection | null {
  const steps = claudeSteps(doc);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

function markActions({ found }: Scene, first: Element, composer: Element, dock: DOMRect): void {
  const scope = chain(first).find((el) => boxOf(el).width > dock.width + 40) ?? chain(first).at(-1);
  if (!scope) return;
  for (const control of scope.querySelectorAll(CONTROLS)) {
    if (composer.contains(control) || found.has('float', control) || found.has('icon', control)) continue;
    const box = boxOf(control);
    if (box.width < 20 || box.width > 44 || !near(box.width, box.height, 10) || box.left < dock.left - 24 || box.right > dock.right + 24) continue;
    if (control.querySelector('svg') && !control.closest('pre, [data-pc-region="userMessage"]')) found.part('icon', control);
  }
}
