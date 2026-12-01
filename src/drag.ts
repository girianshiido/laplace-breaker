import type { Path } from './expression.js';

export interface DragPlan<T> {
  action: T;
  kind: 'extract' | 'cross';
  block: Path;
  caption: string;
  open: string;
  crossed?: string;
}
export interface Grip<T> { path: Path; plan?: DragPlan<T> }
const holdDelay = 340;
let suppressClick = false;

export function bindDrag<T>(
  root: HTMLElement,
  resolve: (paths: Path[], board: HTMLElement) => Grip<T>,
  select: (path: Path, board: HTMLElement) => void,
  commit: (action: T) => void,
  signal?: AbortSignal,
) {
  interface Hand {
    id: number; x: number; y: number; grip: Grip<T>; board: HTMLElement;
    sensor: HTMLElement; started: boolean; moved: boolean; timer: number;
  }
  let hand: Hand | undefined;
  let ghost: HTMLElement | undefined;
  const pathOf = (element: Element) => element.getAttribute('data-grip') as Path;
  function location(event: PointerEvent, active: Hand) {
    const plan = active.grip.plan;
    if (!plan) return false;
    const rect = active.board.getBoundingClientRect();
    if (plan.kind === 'extract') {
      const bound = Array.from(active.board.querySelectorAll('[data-grip]'))
        .find(node => pathOf(node) === plan.block)?.getBoundingClientRect();
      return !!bound && (event.clientX < bound.left - 4 || event.clientX > bound.right + 4 ||
        event.clientY < bound.top - 6 || event.clientY > bound.bottom + 6);
    }
    const equal = active.board.querySelector('.equal')?.getBoundingClientRect();
    if (!equal || event.clientY < rect.top - 26 || event.clientY > rect.bottom + 26) return false;
    const middle = (equal.left + equal.right) / 2;
    return plan.block.startsWith('left') ? event.clientX > middle + 8 : event.clientX < middle - 8;
  }
  function clean() {
    if (!hand) return;
    clearTimeout(hand.timer);
    hand.board.classList.remove('dragging', 'drop-ready');
    hand.board.closest('.arena')?.querySelector('.drag-caption')?.replaceChildren();
    if (hand.sensor.hasPointerCapture(hand.id)) hand.sensor.releasePointerCapture(hand.id);
    ghost?.remove();
    ghost = undefined;
    hand = undefined;
  }
  function start() {
    if (!hand || hand.started) return;
    hand.started = true;
    clearTimeout(hand.timer);
    hand.board.classList.add('dragging');
    if (!hand.grip.plan) return;
    const caption = hand.board.closest('.arena')?.querySelector('.drag-caption');
    if (caption) caption.textContent = hand.grip.plan.caption;
    ghost = document.createElement('span');
    ghost.className = 'laplace-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.innerHTML = hand.grip.plan.open;
    ghost.style.transform = `translate3d(${hand.x - 12}px,${hand.y - 42}px,0)`;
    document.body.append(ghost);
    try { hand.sensor.setPointerCapture(hand.id); } catch { /* Window listeners also receive the gesture. */ }
  }
  signal?.addEventListener('abort', clean, { once: true });
  root.addEventListener('pointerdown', event => {
    suppressClick = false;
    if (hand) clean();
    if (event.button !== 0 || !event.isPrimary) return;
    const target = event.target as Element;
    const sensor = target.closest<HTMLElement>('.math-token[data-value]');
    const board = sensor?.closest<HTMLElement>('.equation');
    if (!sensor || !board) return;
    const paths: Path[] = [];
    for (let node: Element | null = target; node && node !== sensor; node = node.parentElement) {
      if (node.hasAttribute('data-grip')) paths.push(pathOf(node));
    }
    const rootPath = sensor.dataset.value as Path;
    if (!paths.includes(rootPath)) paths.push(rootPath);
    hand = { id: event.pointerId, x: event.clientX, y: event.clientY, grip: resolve(paths, board), board, sensor,
      started: false, moved: false, timer: window.setTimeout(start, holdDelay) };
  }, { signal });
  window.addEventListener('pointerdown', event => {
    if (hand && event.pointerId !== hand.id) clean();
  }, { capture: true, signal });
  root.addEventListener('contextmenu', event => {
    if ((event.target as Element).closest('.math-token')) event.preventDefault();
  }, { signal });
  root.addEventListener('click', event => {
    if (!suppressClick || !event.detail || !(event.target as Element).closest('.arena')) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true, signal });
  window.addEventListener('pointermove', event => {
    if (!hand || hand.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - hand.x, event.clientY - hand.y) >= 8) {
      hand.moved = true;
      if (hand.grip.plan) start();
      else clearTimeout(hand.timer);
    }
    if (!hand.started || !ghost || !hand.grip.plan) return;
    if (event.cancelable) event.preventDefault();
    const inside = location(event, hand);
    hand.board.classList.toggle('drop-ready', inside);
    ghost.style.transform = `translate3d(${event.clientX - 12}px,${event.clientY - 42}px,0)`;
    const content = inside ? hand.grip.plan.crossed ?? hand.grip.plan.open : hand.grip.plan.open;
    if (ghost.dataset.content !== content) { ghost.innerHTML = content; ghost.dataset.content = content; }
  }, { passive: false, signal });
  window.addEventListener('pointerup', event => {
    if (!hand || hand.id !== event.pointerId) return;
    const ended = hand;
    const drop = ended.started && ended.moved && location(event, ended);
    clean();
    if (!ended.started) return;
    suppressClick = true;
    if (drop && ended.grip.plan) commit(ended.grip.plan.action);
    else if (!ended.moved) select(ended.grip.path, ended.board);
  }, { signal });
  window.addEventListener('pointercancel', clean, { signal });
  window.addEventListener('blur', clean, { signal });
  window.addEventListener('resize', clean, { signal });
  window.addEventListener('keydown', event => { if (event.key === 'Escape') clean(); }, { signal });
}
