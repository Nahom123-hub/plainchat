import { isFilled, lookAt } from './look';
import { boxOf, chain, DIALOGS, isTextLeaf, MENUS, sameBox, type Scene } from './scene';

function skinOf(el: Element): Element | null {
  const box = boxOf(el);
  const layers = [el, ...chain(el).slice(0, 3).filter((up) => sameBox(boxOf(up), box, 14)), ...[...el.children].filter((child) => sameBox(boxOf(child), box, 4))];
  return layers.find((layer) => isFilled(lookAt(layer)) && (lookAt(layer)?.radius ?? 0) >= 4) ?? null;
}

export function markOverlays({ doc, found, width, height }: Scene): void {
  for (const menu of doc.querySelectorAll(MENUS)) {
    const box = boxOf(menu);
    if (box.width < 80 || box.height < 24 || box.width > 560) continue;
    const skin = skinOf(menu);
    if (!skin) continue;
    found.region('menu', skin);
    if (skin !== menu) found.part('menu-inner', menu);
    for (const item of menu.querySelectorAll('[role^="menuitem"], [role="option"]')) {
      found.region('menuItem', item);
      const stack = [...item.children];
      for (let visits = 0; stack.length > 0 && visits < 24; visits++) {
        const el = stack.pop();
        if (!el || el.matches('svg, img, [aria-hidden="true"]')) continue;
        if (!isTextLeaf(el)) stack.push(...el.children);
        else if ((lookAt(el)?.fontSize ?? 14) <= 13) found.region('menuHint', el);
      }
    }
  }
  for (const dialog of doc.querySelectorAll(DIALOGS)) {
    const box = boxOf(dialog);
    if (box.width < 120 || box.height < 40 || dialog.querySelector(MENUS)) continue;
    const skin = skinOf(dialog);
    if (!skin) continue;
    const own = boxOf(skin);
    if (own.width >= width * 0.95 || own.height >= height * 0.95) continue;
    found.part('dialog', skin);
  }
}
