const holdDelay = 340;
const splitTravel = 22;
function splitSignAt(target, sensor, x, y) {
    return target.closest('[data-sum-grip]') ?? Array.from(sensor.querySelectorAll('[data-sum-grip]')).find(sign => {
        const rect = sign.getBoundingClientRect();
        const midX = (rect.left + rect.right) / 2;
        const midY = (rect.top + rect.bottom) / 2;
        return Math.abs(x - midX) <= Math.max(22, rect.width / 2 + 8) &&
            Math.abs(y - midY) <= Math.max(22, rect.height / 2 + 8);
    });
}
let suppressClick = false;
export function bindDrag(root, resolve, select, commit, signal) {
    let hand;
    let ghost;
    const pathOf = (element) => element.getAttribute('data-grip');
    function location(event, active) {
        const plan = active.grip.plan;
        if (!plan)
            return false;
        if (plan.kind === 'split') {
            const vertical = Math.abs(event.clientY - active.y);
            return vertical >= splitTravel && vertical >= Math.abs(event.clientX - active.x);
        }
        if (plan.kind === 'extract') {
            const bound = active.bound;
            return !!bound && (event.clientX < bound.left - 4 || event.clientX > bound.right + 4 ||
                event.clientY < bound.top - 6 || event.clientY > bound.bottom + 6);
        }
        const rect = active.board.getBoundingClientRect();
        const middle = active.middle;
        if (active.board.classList.contains('equation-stacked')) {
            if (middle === undefined || event.clientX < rect.left - 12 || event.clientX > rect.right + 12)
                return false;
            return plan.block.startsWith('left') ? event.clientY > middle + 8 : event.clientY < middle - 8;
        }
        if (middle === undefined || event.clientY < rect.top - 26 || event.clientY > rect.bottom + 26)
            return false;
        return plan.block.startsWith('left') ? event.clientX > middle + 8 : event.clientX < middle - 8;
    }
    function clean() {
        if (!hand)
            return;
        clearTimeout(hand.timer);
        hand.board.classList.remove('dragging', 'drop-ready');
        hand.board.closest('.arena')?.querySelector('.drag-caption')?.replaceChildren();
        hand.preview?.parentElement?.classList.remove('drag-source');
        hand.preview?.remove();
        hand.sign?.removeAttribute('data-held-sign');
        if (hand.equal) {
            hand.equal.textContent = '=';
            hand.equal.setAttribute('aria-label', 'égale');
        }
        if (hand.board.hasPointerCapture(hand.id))
            hand.board.releasePointerCapture(hand.id);
        ghost?.remove();
        ghost = undefined;
        hand = undefined;
    }
    function start() {
        if (!hand || hand.started)
            return;
        hand.started = true;
        clearTimeout(hand.timer);
        hand.board.classList.add('dragging');
        if (!hand.grip.plan)
            return;
        const { plan } = hand.grip;
        if (plan.kind === 'extract') {
            hand.bound = Array.from(hand.board.querySelectorAll('[data-grip]'))
                .find(node => pathOf(node) === plan.block)?.getBoundingClientRect();
        }
        hand.equal = hand.board.querySelector('.equal') ?? undefined;
        if (hand.equal) {
            const rect = hand.equal.getBoundingClientRect();
            hand.middle = hand.board.classList.contains('equation-stacked')
                ? (rect.top + rect.bottom) / 2 : (rect.left + rect.right) / 2;
            hand.equal.textContent = '⋯';
            hand.equal.setAttribute('aria-label', 'Égalité suspendue pendant le déplacement');
        }
        if (plan.kind === 'split') {
            hand.sign?.setAttribute('data-held-sign', '');
        }
        else {
            const source = hand.board.querySelectorAll('.side')[plan.side === 'left' ? 0 : 1];
            if (source) {
                hand.preview = document.createElement('span');
                hand.preview.className = 'drag-preview';
                hand.preview.setAttribute('aria-hidden', 'true');
                hand.preview.innerHTML = plan.preview;
                source.classList.add('drag-source');
                source.append(hand.preview);
            }
        }
        const caption = hand.board.closest('.arena')?.querySelector('.drag-caption');
        if (caption)
            caption.textContent = plan.caption;
        ghost = document.createElement('span');
        ghost.className = 'laplace-ghost';
        ghost.setAttribute('aria-hidden', 'true');
        ghost.innerHTML = hand.grip.plan.open;
        ghost.style.transform = `translate3d(${hand.x - 12}px,${hand.y - 42}px,0)`;
        document.body.append(ghost);
        try {
            hand.board.setPointerCapture(hand.id);
        }
        catch { /* Window listeners also receive the gesture. */ }
    }
    signal?.addEventListener('abort', clean, { once: true });
    root.addEventListener('pointerdown', event => {
        suppressClick = false;
        if (hand)
            clean();
        if (event.button !== 0 || !event.isPrimary)
            return;
        const target = event.target;
        const signToken = target.closest('[data-term-sign]')?.nextElementSibling;
        const sensor = target.closest('.math-token[data-value]') ??
            (signToken instanceof HTMLElement && signToken.matches('.math-token[data-value]') ? signToken : null);
        const board = sensor?.closest('.equation');
        if (!sensor || !board)
            return;
        const rootPath = sensor.dataset.value;
        function pathsFrom(element) {
            const paths = [];
            for (let node = element; node && node !== sensor; node = node.parentElement) {
                if (node.hasAttribute('data-grip'))
                    paths.push(pathOf(node));
            }
            if (!paths.includes(rootPath))
                paths.push(rootPath);
            return paths;
        }
        const sign = splitSignAt(target, sensor, event.clientX, event.clientY);
        const cut = sign?.getAttribute('data-sum-grip');
        const spectralDelay = target.closest('[data-delay-grip]')?.getAttribute('data-delay-grip');
        const paths = pathsFrom(target);
        let grip = resolve(paths, board, cut, spectralDelay);
        if (!grip.plan && event.pointerType === 'touch') {
            // MathML glyph boxes can overlap across the fraction bar.
            for (const hit of document.elementsFromPoint(event.clientX, event.clientY)) {
                const nested = hit.closest('[data-grip]');
                if (!nested || !sensor.contains(nested) || paths.includes(pathOf(nested)))
                    continue;
                const alternative = resolve(pathsFrom(nested), board);
                if (!alternative.plan)
                    continue;
                grip = alternative;
                break;
            }
        }
        hand = { id: event.pointerId, x: event.clientX, y: event.clientY, grip, board, sign: sign ?? undefined,
            started: false, moved: false, timer: window.setTimeout(start, holdDelay) };
    }, { signal });
    window.addEventListener('pointerdown', event => {
        if (hand && event.pointerId !== hand.id)
            clean();
    }, { capture: true, signal });
    // Android may start text search before contextmenu, even on MathML.
    // Reserve only contacts already handled by our pointer gesture.
    root.addEventListener('touchstart', event => {
        const target = event.target;
        if (!hand || event.touches.length !== 1 || !event.cancelable ||
            !(target instanceof Element) || !hand.board.contains(target))
            return;
        event.preventDefault();
        hand.tapTarget = target;
    }, { capture: true, passive: false, signal });
    for (const type of ['contextmenu', 'selectstart', 'dragstart']) {
        root.addEventListener(type, event => {
            if (event.target instanceof Element && event.target.closest('.equation'))
                event.preventDefault();
        }, { capture: true, signal });
    }
    root.addEventListener('click', event => {
        if (!suppressClick || !event.detail || !event.target.closest('.arena'))
            return;
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
    }, { capture: true, signal });
    window.addEventListener('pointermove', event => {
        if (!hand || hand.id !== event.pointerId)
            return;
        if (Math.hypot(event.clientX - hand.x, event.clientY - hand.y) >= 8) {
            hand.moved = true;
            if (hand.grip.plan)
                start();
            else
                clearTimeout(hand.timer);
        }
        if (!hand.started || !ghost || !hand.grip.plan)
            return;
        if (event.cancelable)
            event.preventDefault();
        const inside = location(event, hand);
        hand.board.classList.toggle('drop-ready', inside);
        ghost.style.transform = `translate3d(${event.clientX - 12}px,${event.clientY - 42}px,0)`;
        const content = inside ? hand.grip.plan.crossed ?? hand.grip.plan.open : hand.grip.plan.open;
        if (ghost.dataset.content !== content) {
            ghost.innerHTML = content;
            ghost.dataset.content = content;
        }
    }, { passive: false, signal });
    window.addEventListener('pointerup', event => {
        if (!hand || hand.id !== event.pointerId)
            return;
        const ended = hand;
        const drop = ended.started && ended.moved && location(event, ended);
        clean();
        if (!ended.started) {
            // Cancelling touchstart also cancels the normal short tap. Keep the
            // original glyph as target for coefficients and initial conditions.
            if (ended.tapTarget && !ended.moved && ended.tapTarget.isConnected) {
                suppressClick = true;
                ended.tapTarget.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
            }
            return;
        }
        suppressClick = true;
        if (drop && ended.grip.plan)
            commit(ended.grip.plan.action);
        else if (!ended.moved)
            select(ended.grip.path, ended.board);
    }, { signal });
    window.addEventListener('pointercancel', clean, { signal });
    window.addEventListener('blur', clean, { signal });
    window.addEventListener('resize', clean, { signal });
    window.addEventListener('keydown', event => { if (event.key === 'Escape')
        clean(); }, { signal });
}
