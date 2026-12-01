import { number } from './exact.js';
import { rate } from './content.js';
export function drawPlot(canvas, level, basis, causal) {
    const box = canvas.getBoundingClientRect();
    const scale = Math.min(2, devicePixelRatio);
    canvas.width = Math.max(1, Math.round(box.width * scale));
    canvas.height = Math.max(1, Math.round(box.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx || box.width < 5)
        return;
    ctx.scale(scale, scale);
    const xStart = causal ? -.65 : 0;
    const frequency = basis.find(term => term.frequency)?.frequency;
    const decay = basis.find(term => term.rate.n < 0n)?.rate;
    const switches = [...new Set(basis.flatMap(term => term.shift?.n ? [number(term.shift)] : []))].sort((a, b) => a - b);
    const xEnd = (switches.at(-1) ?? 0) + (frequency ? Math.max(2, 4 * Math.PI / number(frequency))
        : level?.second ? decay ? 4 / Math.abs(number(decay)) : 5
            : level ? 4 / Math.abs(number(rate(level))) : 5);
    const f = (t) => level ? basis.reduce((v, term) => {
        const localTime = t - (term.shift ? number(term.shift) : 0);
        if (localTime < 0)
            return v;
        const angle = term.frequency ? number(term.frequency) * localTime : 0;
        const wave = term.wave === 'sin' ? Math.sin(angle) : term.wave === 'cos' ? Math.cos(angle) : 1;
        return v + number(term.coefficient) * localTime ** term.degree * Math.exp(number(term.rate) * localTime) * wave;
    }, 0) : 1 - .75 * Math.exp(-1.35 * t);
    const times = [...switches, ...Array.from({ length: 160 }, (_, i) => xEnd * i / 159)].sort((a, b) => a - b);
    const samples = times.map(f);
    const lo = Math.min(0, ...samples);
    const hi = Math.max(.25, ...samples);
    const span = (hi - lo) * 1.18;
    const pad = level ? 22 : 11;
    const xs = (x) => pad + (box.width - 2 * pad) * (x - xStart) / (xEnd - xStart);
    const ys = (y) => box.height - pad - (box.height - 2 * pad) * (y - lo + (span - (hi - lo)) / 2) / span;
    function line(color, width, points) {
        ctx.beginPath();
        points.forEach(([x, y], i) => {
            if (i)
                ctx.lineTo(xs(x), ys(y));
            else
                ctx.moveTo(xs(x), ys(y));
        });
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
    }
    line('#6c7994', 1, [[xStart, 0], [xEnd, 0]]);
    line('#6c7994', 1, [[0, lo], [0, hi]]);
    if (causal)
        line('#a99be7', 2, [[xStart, 0], [0, 0]]);
    ctx.setLineDash([3, 4]);
    for (const time of switches)
        line('#a99be7', 1, [[time, lo], [time, hi]]);
    ctx.setLineDash([]);
    line('#78ebc9', 2.4, samples.map((y, i) => [times[i], y]));
    function point(x, y, filled) {
        ctx.beginPath();
        ctx.arc(xs(x), ys(y), 3.5, 0, Math.PI * 2);
        ctx.fillStyle = filled ? '#78ebc9' : '#121a2a';
        ctx.strokeStyle = filled ? '#78ebc9' : '#a99be7';
        ctx.fill();
        ctx.stroke();
    }
    if (causal && Math.abs(f(0)) > 1e-8)
        point(0, 0, false);
    point(0, f(0), true);
    if (level) {
        ctx.fillStyle = '#afbdd3';
        ctx.font = '12px system-ui';
        ctx.fillText('t', xs(xEnd) + 7, ys(0) + 5);
        for (const time of switches)
            ctx.fillText(String(time), xs(time) + 4, ys(0) + 14);
        ctx.fillText('0', xs(0) + 4, ys(0) + 14);
        ctx.fillText(causal ? 'y_c' : 'y', xs(0) + 5, 15);
    }
}
