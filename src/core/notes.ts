export interface Note {
  readonly box: Element;
  readonly input: Element;
  form: string;
  changes: number;
  history: string[];
  checks: Record<string, number | string | boolean>;
}

const notes: Note[] = [];

export function noteForm(box: Element, input: Element, form: string, checks: Note['checks']): void {
  let note = notes.find((known) => known.box === box);
  if (!note) {
    note = { box, input, form: '', changes: -1, history: [], checks };
    notes.push(note);
    if (notes.length > 4) notes.shift();
  }
  note.checks = checks;
  if (note.form === form) return;
  note.form = form;
  note.changes++;
  note.history = [...note.history, `${Math.round(performance.now())} ${form}`].slice(-20);
}

function depthOf(el: Element, root: Element): number {
  let depth = 0;
  for (let up: Element | null = el; up && up !== root; up = up.parentElement) depth++;
  return depth;
}

function describe(el: Element): Record<string, unknown> {
  const style = getComputedStyle(el);
  const box = el.getBoundingClientRect();
  const layer = (side: string): string => {
    const own = getComputedStyle(el, side);
    return own.content === 'none' || own.content === 'normal' ? '' : `${own.display} ${own.position} ${own.width} ${own.height}`;
  };
  return {
    tag: el.localName,
    box: [box.x, box.y, box.width, box.height].map((value) => Math.round(value * 10) / 10),
    display: style.display,
    position: style.position,
    inset: style.position === 'static' ? '' : `${style.top} ${style.right} ${style.bottom} ${style.left}`,
    padding: style.padding,
    margin: style.margin,
    border: style.borderWidth,
    height: style.height,
    minHeight: style.minHeight,
    maxHeight: style.maxHeight,
    overflow: style.overflow,
    transform: style.transform,
    opacity: style.opacity,
    visibility: style.visibility,
    line: style.lineHeight,
    scroll: [el.scrollTop, el.scrollHeight, el.clientHeight],
    inline: el instanceof HTMLElement ? [...el.style] : [],
    before: layer('::before'),
    after: layer('::after'),
    children: el.childElementCount,
  };
}

export function readNotes(): unknown[] {
  return notes.filter(({ box }) => box.isConnected).map(({ box, input, form, changes, history, checks }) => {
    const controls = [...box.querySelectorAll('button, a[href], [role="button"]')];
    const path = [box, ...box.querySelectorAll('*')].filter((el) =>
      el === box || el.contains(input) || el.parentElement?.contains(input) || controls.some((control) => el.contains(control)));
    return {
      form, changes, history, checks,
      elements: path.slice(0, 60).map((el) => ({ depth: depthOf(el, box), isInput: el === input, isControl: controls.includes(el), ...describe(el) })),
    };
  });
}
