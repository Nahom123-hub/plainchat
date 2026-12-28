export const REST_ATTR = 'data-pc-rest';

const WAIT_MS = 400;
const HEAVY = 10;
const WRAPPER = 'response-element';

const READY = `[${REST_ATTR}="ready"]`;

type Stage = 'ready' | 'on' | 'never';

interface Plan {
  readonly body: Element;
  readonly blocks: readonly Element[];
}

export interface RestClasses {
  readonly turn: string;
  readonly text: string;
}

export interface Rest {
  check(): void;
  stop(): void;
}

export function restTurns(doc: Document, { turn, text }: RestClasses): Rest {
  const view = doc.defaultView ?? window;
  const turns = doc.getElementsByClassName(turn);
  const texts = doc.getElementsByClassName(text);
  let count = 0;
  let last: Element | null = null;
  let lastBlock: Element | null = null;
  let timer: number | undefined;
  let frame = 0;

  const isHeavy = (el: Element): boolean => el.getElementsByTagName('*').length >= HEAVY;
  const endOf = (list: HTMLCollectionOf<Element>): Element | null => list[list.length - 1] ?? null;

  function blocksIn(body: Element, isWriting: boolean): Element[] {
    const blocks = [...body.children];
    return (isWriting ? blocks.slice(0, -1) : blocks)
      .flatMap((block) => (block.localName === WRAPPER ? [...block.children] : [block]))
      .filter((block) => !block.hasAttribute(REST_ATTR) && isHeavy(block));
  }

  const heightOf = (el: Element): number => el.getBoundingClientRect().height;
  const setAll = (els: readonly Element[], stage: Stage): void => {
    for (const el of els) el.setAttribute(REST_ATTR, stage);
  };

  function prepare(plans: readonly Plan[]): void {
    const before = plans.map(({ body }) => heightOf(body));
    for (const { blocks } of plans) setAll(blocks, 'ready');
    const moved = plans.filter(({ body }, index) => Math.abs(heightOf(body) - (before[index] ?? 0)) > 0.5);
    for (const { blocks } of moved) setAll(blocks, 'never');
    for (const { body, blocks } of moved) {
      if (blocks.length < 2) continue;
      const height = heightOf(body);
      for (const block of blocks) {
        block.setAttribute(REST_ATTR, 'ready');
        if (Math.abs(heightOf(body) - height) > 0.5) block.setAttribute(REST_ATTR, 'never');
      }
    }
  }

  function settle(): void {
    frame = 0;
    const end = endOf(turns);
    const open = [...turns].filter((el) => el.getAttribute(REST_ATTR) !== 'on');
    const ready = open.flatMap((el) => [el, ...el.querySelectorAll(READY)]).filter((el) => el.matches(READY));
    const fresh = open.filter((el) => el !== end && !el.hasAttribute(REST_ATTR) && heightOf(el) > 0);
    const plans = open
      .flatMap((el) => [...el.getElementsByClassName(text)].map((body) => ({ body, blocks: blocksIn(body, el === end) })))
      .filter(({ body, blocks }) => blocks.length > 0 && heightOf(body) > 0);
    prepare(plans);
    setAll(fresh, 'ready');
    setAll(ready, 'on');
    if (plans.length > 0 || open.some((el) => el !== end)) wait();
  }

  function wait(): void {
    if (timer !== undefined || frame !== 0) return;
    timer = view.setTimeout(() => {
      timer = undefined;
      frame = view.requestAnimationFrame(settle);
    }, WAIT_MS);
  }

  function check(): void {
    const end = endOf(turns);
    const block = endOf(texts)?.lastElementChild ?? null;
    if (turns.length === count && end === last && block === lastBlock) return;
    count = turns.length;
    last = end;
    lastBlock = block;
    end?.removeAttribute(REST_ATTR);
    wait();
  }

  check();
  return {
    check,
    stop() {
      view.clearTimeout(timer);
      view.cancelAnimationFrame(frame);
      for (const el of doc.querySelectorAll(`[${REST_ATTR}]`)) el.removeAttribute(REST_ATTR);
    },
  };
}
