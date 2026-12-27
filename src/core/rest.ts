export const REST_ATTR = 'data-pc-rest';

const WAIT_MS = 400;

export interface Rest {
  check(): void;
  stop(): void;
}

export function restTurns(doc: Document, className: string): Rest {
  const view = doc.defaultView ?? window;
  const turns = doc.getElementsByClassName(className);
  let count = 0;
  let last: Element | null = null;
  let timer: number | undefined;
  let frame = 0;

  function settle(): void {
    frame = 0;
    const end = turns[turns.length - 1];
    let isDone = true;
    for (const el of [...turns]) {
      if (el === end || el.getAttribute(REST_ATTR) === 'on') continue;
      isDone = false;
      if (el.getAttribute(REST_ATTR) === 'ready') el.setAttribute(REST_ATTR, 'on');
      else if (el.getBoundingClientRect().height > 0) el.setAttribute(REST_ATTR, 'ready');
    }
    if (!isDone) wait();
  }

  function wait(): void {
    view.clearTimeout(timer);
    timer = view.setTimeout(() => {
      view.cancelAnimationFrame(frame);
      frame = view.requestAnimationFrame(settle);
    }, WAIT_MS);
  }

  function check(): void {
    const end = turns[turns.length - 1] ?? null;
    if (turns.length === count && end === last) return;
    count = turns.length;
    last = end;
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
