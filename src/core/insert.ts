import { currentView } from '../sites/google/gate';
import type { InsertResult } from './messages';

const PREFERRED = [
  '[data-pc-region="composerInput"]',
  'rich-textarea .ql-editor',
  '[data-test-id="prompt-input"]',
  '[data-testid="chat-input"]',
];
const EDITABLE = 'textarea, [contenteditable]:not([contenteditable="false"])';
const PARAGRAPH_EDITORS = '.ql-editor, .ProseMirror';
const NOT_MESSAGES = '[aria-hidden="true"], [inert], .cm-content, .monaco-editor, .ql-clipboard';
const SETTLE_MS = 60;

const settle = (): Promise<void> => new Promise((done) => setTimeout(done, SETTLE_MS));

function editorOf(el: Element): HTMLElement | null {
  const found = el.matches(EDITABLE) ? el : el.querySelector(EDITABLE);
  if (found instanceof HTMLTextAreaElement) return found.disabled || found.readOnly ? null : found;
  return found instanceof HTMLElement && found.isContentEditable ? found : null;
}

function isShown(el: HTMLElement): boolean {
  const view = el.ownerDocument.defaultView ?? window;
  const box = el.getBoundingClientRect();
  return (
    box.width >= 100 &&
    box.height >= 10 &&
    box.bottom > 0 &&
    box.right > 0 &&
    box.top < view.innerHeight &&
    box.left < view.innerWidth &&
    view.getComputedStyle(el).visibility === 'visible' &&
    !el.closest(NOT_MESSAGES)
  );
}

function findBox(doc: Document): HTMLElement | null {
  const bottom = (el: Element): number => el.getBoundingClientRect().bottom;
  for (const selector of [...PREFERRED, EDITABLE]) {
    const boxes = [...doc.querySelectorAll(selector)].flatMap((el) => editorOf(el) ?? []).filter(isShown);
    if (boxes.length > 0) return boxes.reduce((low, box) => (bottom(box) > bottom(low) ? box : low));
  }
  return null;
}

const contentOf = (box: HTMLElement): string =>
  box instanceof HTMLTextAreaElement ? box.value : (box.textContent ?? '');

const comparable = (text: string): string => text.replace(/[^\p{L}\p{N}]+/gu, '') || text.trim();

function placeCaret(box: HTMLElement, atEnd: boolean): void {
  if (box instanceof HTMLTextAreaElement) {
    const at = atEnd ? box.value.length : 0;
    box.setSelectionRange(at, at);
    return;
  }
  let node: Node = box;
  let offset = atEnd ? box.childNodes.length : 0;
  for (let child = atEnd ? box.lastChild : box.firstChild; child; child = atEnd ? child.lastChild : child.firstChild) {
    if (child instanceof Text) {
      node = child;
      offset = atEnd ? child.length : 0;
      break;
    }
    if (!(child instanceof HTMLElement) || child.tagName === 'BR' || child.contentEditable === 'false') {
      offset = atEnd ? node.childNodes.length - 1 : 0;
      break;
    }
    node = child;
    offset = atEnd ? child.childNodes.length : 0;
  }
  box.ownerDocument.getSelection()?.collapse(node, offset);
}

function holdsCaret(box: HTMLElement): boolean {
  if (box instanceof HTMLTextAreaElement) return box.ownerDocument.activeElement === box;
  return box.contains(box.ownerDocument.getSelection()?.anchorNode ?? null);
}

function type(box: HTMLElement, text: string): void {
  const doc = box.ownerDocument;
  if (!box.matches(PARAGRAPH_EDITORS)) {
    doc.execCommand('insertText', false, text);
    return;
  }
  text.split('\n').forEach((line, index) => {
    if (index > 0) doc.execCommand('insertParagraph');
    if (line) doc.execCommand('insertText', false, line);
  });
}

function paste(box: HTMLElement, text: string): void {
  const data = new DataTransfer();
  data.setData('text/plain', text);
  const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data });
  if (event.clipboardData && !event.clipboardData.getData('text/plain')) {
    event.clipboardData.setData('text/plain', text);
  }
  box.dispatchEvent(event);
}

function prepend(box: HTMLTextAreaElement, text: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  setter?.call(box, text + box.value);
  box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
}

function scrollToEnd(box: HTMLElement): void {
  let el: Element | null = box;
  for (let depth = 0; el && depth < 5; depth++, el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(overflowY)) el.scrollTop = el.scrollHeight;
  }
}

async function add(doc: Document, prompt: string): Promise<InsertResult> {
  if (doc.location.hostname === 'www.google.com' && !currentView(doc)) return 'no-box';
  const box = findBox(doc);
  if (!box) return 'no-box';

  const text = prompt.replace(/\r\n?/g, '\n').trim();
  if (!text) return 'failed';
  if (comparable(contentOf(box)).startsWith(comparable(text))) return 'already';
  const block = `${text}\n\n`;
  if (box instanceof HTMLTextAreaElement && box.maxLength >= 0 && box.value.length + block.length > box.maxLength) {
    return 'too-long';
  }

  box.focus();
  await settle();
  placeCaret(box, false);
  await settle();

  const before = contentOf(box);
  const unchanged = (): boolean => contentOf(box) === before;
  if (holdsCaret(box)) type(box, block);
  await settle();
  if (unchanged()) {
    paste(box, block);
    await settle();
  }
  if (unchanged() && box instanceof HTMLTextAreaElement) {
    prepend(box, block);
    await settle();
  }
  if (unchanged()) return 'failed';

  box.focus();
  placeCaret(box, true);
  scrollToEnd(box);
  await settle();
  return 'added';
}

let running: Promise<InsertResult> | null = null;

export function insertPrompt(doc: Document, prompt: string): Promise<InsertResult> {
  running ??= add(doc, prompt).finally(() => {
    running = null;
  });
  return running;
}
