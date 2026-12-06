// A phase-based, symmetric pixel-art orb renderer. Every animated value is a
// function of an angle that completes an integer number of turns, so
// frame(0) === frame(duration) and nothing is born or dies at the seam. All
// motifs are drawn on a crisp pixel grid centred at (80, 80) of the
// 160×160 canvas and never touch the outermost pixel border.
import { SPRITE_MOTIF_GROUPS, isSpriteMotif, drawSpriteMotif } from './SpriteArt.js?v=2';

export { SPRITE_MOTIF_KEYS, isSpriteMotif } from './SpriteArt.js?v=2';

const TAU = Math.PI * 2;
const CX = 80;
const CY = 80;
const clamp = (value, low, high) => Math.max(low, Math.min(value, high));

// Ease-in-out with zero derivative at both cycle boundaries, so
// angle(easedPhase(23/24)) sits within ~0.2° of TAU (≡ 0) instead of 15° away.
// This makes frame(23/24) ≈ frame(0) and eliminates wrap jumps at the cycle seam.
export const ease = (t) => t - Math.sin(t * TAU) / TAU;

const randomFromSeed = (seed) => {
    let state = seed >>> 0;
    return () => {
        state += 0x6d2b79f5;
        let value = state;
        value = Math.imul(value ^ value >>> 15, value | 1);
        value ^= value + Math.imul(value ^ value >>> 7, value | 61);
        return ((value ^ value >>> 14) >>> 0) / 4294967296;
    };
};

// Style-cache helpers so the hot fillRect paths do not reparse CSS colors on
// every pixel. `dot` draws crisp opaque blocks; `softDot` draws alpha blocks.
// Both clamp geometry strictly inside the 160×160 frame (x/y in [1, 158]).
const drawStates = new WeakMap();
const NO_COLOR = Symbol('no-color');

const stateFor = (context) => {
    let state = drawStates.get(context);
    if (!state) {
        state = { color: NO_COLOR, alpha: Number.NaN };
        drawStates.set(context, state);
    }
    return state;
};

const resetDrawState = (context) => {
    const state = stateFor(context);
    state.color = NO_COLOR;
    state.alpha = Number.NaN;
};

const dot = (context, x, y, size, color, alpha = 1) => {
    const width = Math.max(1, Math.round(size));
    const px = clamp(Math.round(x - width / 2), 3, 156 - width);
    const py = clamp(Math.round(y - width / 2), 3, 156 - width);
    const state = stateFor(context);
    const nextAlpha = clamp(alpha, 0, 1);
    if (state.color !== color) {
        context.fillStyle = color;
        state.color = color;
    }
    if (state.alpha !== nextAlpha) {
        context.globalAlpha = nextAlpha;
        state.alpha = nextAlpha;
    }
    context.fillRect(px, py, width, width);
};

const softDot = (context, x, y, size, color, alpha) => {
    const width = Math.max(1, Math.round(size));
    const px = clamp(Math.round(x - width / 2), 1, 158 - width);
    const py = clamp(Math.round(y - width / 2), 1, 158 - width);
    const nextAlpha = clamp(alpha, 0, 1);
    if (nextAlpha <= 0) return;
    const state = stateFor(context);
    if (state.color !== color) {
        context.fillStyle = color;
        state.color = color;
    }
    if (state.alpha !== nextAlpha) {
        context.globalAlpha = nextAlpha;
        state.alpha = nextAlpha;
    }
    context.fillRect(px, py, width, width);
};

export const LOOP_MOTIF_GROUPS = [
    ...SPRITE_MOTIF_GROUPS,
    { label: 'Original', motifs: {
        mandala: 'Petal mandala', sigil: 'Arcane sigil', orbit: 'Orbital rings',
        spiral: 'Spiral vortex', prism: 'Turning prism', lightning: 'Branch lightning',
        waves: 'Wave flower'
    } },
    { label: 'Celestial', motifs: {
        starburst: 'Starburst', sunwheel: 'Sun wheel', eclipse: 'Eclipse',
        blackhole: 'Black hole', comet: 'Twin comet', nova: 'Nova shockwave'
    } },
    { label: 'Runes & portals', motifs: {
        pentagram: 'Pentagram', hexagram: 'Hexagram', runicCross: 'Runic cross',
        clockwork: 'Clockwork seal', radar: 'Radar sweep', portal: 'Portal gate'
    } },
    { label: 'Crystals & blades', motifs: {
        tetrahedron: 'Tetrahedron', octahedron: 'Octahedron', crystalBloom: 'Crystal bloom',
        crystalCage: 'Crystal cage', shuriken: 'Shuriken'
    } },
    { label: 'Organic', motifs: {
        daisy: 'Daisy', rose: 'Rose spiral', lotus: 'Lotus',
        vine: 'Vine', thornRing: 'Thorn ring'
    } },
    { label: 'Elemental Orbs', motifs: {
        soap: 'Soap bubble', plasmaOrb: 'Plasma orb', vapor: 'Vapor orb',
        light: 'Light orb', fireOrb: 'Fire orb', sound: 'Sound orb',
        magma: 'Magma orb', ice: 'Ice orb', electricity: 'Electricity orb',
        water: 'Water orb', gravity: 'Gravity orb'
    } },
    { label: 'Motion & space', motifs: {
        helix: 'Helix', dna: 'DNA strand', tunnel: 'Tunnel',
        lissajous: 'Lissajous knot', infinity: 'Infinity loop'
    } },
    { label: 'Arcade & particles', motifs: {
        glitch: 'Glitch burst', lattice: 'Lattice', checker: 'Checker pulse',
        sparks: 'Spark shower', chain: 'Chain links'
    } }
];

// A null-prototype, frozen registry: recipe-supplied motif names can never
// resolve to inherited Object.prototype members or mutate the lookup table.
export const LOOP_MOTIFS = Object.freeze(
    Object.assign(Object.create(null), ...LOOP_MOTIF_GROUPS.map((group) => group.motifs))
);

// Motif -> visual core style.
const CORE_STYLE = Object.freeze({
    soap: 'bubble', eclipse: 'void', blackhole: 'void', gravity: 'void',
    fireOrb: 'crust', magma: 'crust', ice: 'facet', crystalBloom: 'facet'
});
const coreStyle = (motif) => Object.hasOwn(CORE_STYLE, motif) ? CORE_STYLE[motif] : 'shaded';

const FALLBACK_PALETTE = Object.freeze(['#ffffff', '#ef8dff', '#a855f7', '#6422b8', '#20083d']);
const colors = (recipe) => Array.isArray(recipe.palette) && recipe.palette.length
    ? recipe.palette
    : FALLBACK_PALETTE;
const turns = (recipe) => (recipe.direction || 1) * (recipe.loopTurns || 1);
const points = (recipe) => clamp(Math.round(recipe.symmetry || 6), 3, 12);
const motifRadius = (recipe) => clamp((recipe.radius || 55) * (recipe.scale || 1) * 0.77, 31, 57);
const pulse = (recipe, angle) => {
    const style = recipe.temporalStyle;
    if (style === 'double-pulse') return 0.78 + 0.22 * Math.cos(angle * 2);
    if (style === 'staggered') return 0.82 + 0.18 * Math.sin(angle * 3);
    if (style === 'echo') return 0.86 + 0.14 * Math.cos(angle * 3);
    if (style === 'slow-build') return 0.66 + 0.34 * (0.5 - 0.5 * Math.cos(angle));
    return 0.84 + 0.16 * Math.cos(angle);
};

const polar = (angle, radius) => ({ x: CX + Math.cos(angle) * radius, y: CY + Math.sin(angle) * radius });
const angDiff = (a, b) => { let d = ((a - b + Math.PI) % TAU + TAU) % TAU - Math.PI; return d < 0 ? -d : d; };

// -----------------------------------------------------------------------------
// Orb core: layered, 4–5 tone pixel-shaded sphere with a radial soft-glow halo.
// Rendered on a 48×48 logical pixel grid (3×3 crisp blocks on the 160 canvas).
// -----------------------------------------------------------------------------
const drawOrbCore = (context, recipe, angle, style = 'shaded') => {
    const c = colors(recipe);
    const radius = clamp(motifRadius(recipe) * 0.72, 20, 44);
    const logicalRadius = radius / 3;
    const glowMax = Math.min(radius * 1.7 / 3, 24);
    const highlight = angle + Math.PI / 3;
    const beat = 0.94 + 0.06 * Math.sin(angle * 2);
    const bubble = style === 'bubble';
    const crust = style === 'crust';
    const voided = style === 'void';
    const faceted = style === 'facet';

    for (let j = 0; j < 48; j += 1) {
        const dy = j - 23.5;
        for (let i = 0; i < 48; i += 1) {
            const dx = i - 23.5;
            const d = Math.hypot(dx, dy);
            const x = 8 + i * 3 + 1.5;
            const y = 8 + j * 3 + 1.5;
            if (d <= logicalRadius) {
                let tone = Math.min(4, Math.floor((d / logicalRadius) * 5));
                let color = c[tone];
                let alpha = 1;
                if (faceted) {
                    tone = Math.min(4, Math.floor((d / logicalRadius) * 6) % 5);
                    color = c[tone];
                } else {
                    const cellAngle = Math.atan2(dy, dx);
                    if (angDiff(cellAngle, highlight) < 0.9 && d > logicalRadius * 0.25 && d < logicalRadius * 0.92) {
                        color = c[0];
                        alpha = 0.92 * beat;
                    } else if (bubble && d > logicalRadius * 0.8) {
                        color = c[0];
                        alpha = 0.5 + 0.4 * Math.cos(angDiff(cellAngle, highlight));
                    } else if (crust && d > logicalRadius * 0.82) {
                        color = c[4];
                        alpha = 0.9;
                    } else if (voided && d < logicalRadius * 0.3) {
                        color = c[4];
                        alpha = 0.95;
                    }
                }
                dot(context, x, y, 3, color, alpha);
            } else if (d <= glowMax) {
                const g = 1 - d / glowMax;
                const alpha = g * g * 0.40 * (0.80 + 0.20 * Math.sin(angle));
                if (alpha > 0.03) softDot(context, x, y, 3, crust ? c[4] : c[2], alpha);
            }
        }
    }
    dot(context, CX, CY, voided ? 1 : 2, c[0], voided ? 0.35 : 1);
};

// -----------------------------------------------------------------------------
// Shared symmetric accent builders.
// -----------------------------------------------------------------------------
const ringDots = (context, count, radius, angle, speed, color, alpha, size, offset = 0) => {
    const spin = angle * speed + offset;
    for (let j = 0; j < count; j += 1) {
        const point = polar(spin + j * TAU / count, radius);
        dot(context, point.x, point.y, size, color, alpha);
    }
};

const arcPair = (context, theta, radius, span, color, alpha, size) => {
    const drawArc = (t) => {
        for (let step = 0; step <= 22; step += 1) {
            const a = t - span / 2 + (span * step) / 22;
            const point = polar(a, radius);
            dot(context, point.x, point.y, size, color, alpha);
        }
    };
    drawArc(theta);
    drawArc(theta + Math.PI);
};

const rayPair = (context, theta, inner, outer, color, alpha, size) => {
    const drawRay = (t) => {
        const from = polar(t, inner);
        const to = polar(t, outer);
        const steps = Math.max(2, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 2));
        for (let step = 0; step <= steps; step += 1) {
            const f = step / steps;
            dot(context, from.x + (to.x - from.x) * f, from.y + (to.y - from.y) * f, size, color, alpha);
        }
    };
    drawRay(theta);
    drawRay(theta + Math.PI);
};

const leaf = (context, cx, cy, direction, length, width, color, alpha = 0.85, size = 2) => {
    for (const side of [-1, 1]) {
        for (let step = 0; step <= 36; step += 1) {
            const unit = step / 36;
            const along = (unit - 0.5) * length;
            const across = side * Math.sin(unit * Math.PI) * width;
            const x = cx + along * Math.cos(direction) - across * Math.sin(direction);
            const y = cy + along * Math.sin(direction) + across * Math.cos(direction);
            dot(context, x, y, size, color, alpha);
        }
    }
};

// -----------------------------------------------------------------------------
// Motif renderers. Each draws the shared orb core plus a strictly k-fold,
// centred accent animation driven only by `angle`.
// -----------------------------------------------------------------------------
const drawMandala = (context, recipe, angle) => {
    const c = colors(recipe); const p = points(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let layer = 0; layer < 2; layer += 1) {
        const base = r * (layer ? 0.5 : 1);
        for (let step = 0; step <= 200; step += 1) {
            const unit = step / 200;
            const theta = unit * TAU + spin * (layer ? -1 : 1);
            const dist = base * (0.55 + 0.45 * Math.cos(theta * p - spin));
            const point = polar(theta, dist);
            dot(context, point.x, point.y, layer ? 1 : 2, c[layer ? 3 : 1], layer ? 0.6 : 0.85);
        }
    }
    for (let j = 0; j < p; j += 1) {
        const theta = j * TAU / p + spin;
        const tip = polar(theta, r * 0.85);
        dot(context, tip.x, tip.y, 3, c[0], 1);
    }
    ringDot(context, r * 0.2, c[4], 0.9, 2);
    dot(context, CX, CY, 4, c[0], 1);
};

const ringDot = (context, radius, color, alpha, size) => {
    for (let step = 0; step <= Math.max(60, Math.round(radius * 3)); step += 1) {
        const point = polar((step / Math.max(1, Math.round(radius * 3))) * TAU, radius);
        dot(context, point.x, point.y, size, color, alpha);
    }
};

const drawSigil = (context, recipe, angle) => {
    const c = colors(recipe); const p = points(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    polygon(context, p, r, spin, c[1], 0.9, 2);
    polygon(context, p, r * 0.62, -spin, c[3], 0.7, 1);
    for (let j = 0; j < p; j += 1) {
        const theta = j * TAU / p + spin;
        const inside = polar(theta, r * 0.78);
        const outside = polar(theta, r * 0.97);
        line(context, inside.x, inside.y, outside.x, outside.y, c[0], 0.8, 1);
        dot(context, outside.x, outside.y, 2, c[0], 0.95);
    }
    dot(context, CX, CY, 3, c[0], 1);
};

const drawOrbit = (context, recipe, angle) => {
    const c = colors(recipe); const p = points(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let ring = 0; ring < 3; ring += 1) {
        const tilt = ring * TAU / 3 + spin * (ring % 2 ? -1 : 1) * 0.25;
        const flat = ring === 1 ? 0.35 : 0.5;
        for (let step = 0; step <= 160; step += 1) {
            const theta = (step / 160) * TAU;
            const x = Math.cos(theta) * r;
            const y = Math.sin(theta) * r * flat;
            const point = {
                x: CX + x * Math.cos(tilt) - y * Math.sin(tilt),
                y: CY + x * Math.sin(tilt) + y * Math.cos(tilt)
            };
            dot(context, point.x, point.y, ring === 1 ? 2 : 1, c[(ring + 1) % c.length], 0.65 + ring * 0.1);
        }
    }
    for (let j = 0; j < p; j += 1) {
        const theta = spin + j * TAU / p;
        const point = polar(theta, r * 0.86);
        dot(context, point.x, point.y, 3, c[0], 1);
    }
    polygon(context, 6, 11, -spin, c[2], 0.9, 2);
};

const drawSpiral = (context, recipe, angle) => {
    const c = colors(recipe); const arms = clamp(Math.round(points(recipe) / 2), 3, 6); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let arm = 0; arm < arms; arm += 1) {
        for (const sign of [1, -1]) {
            for (let step = 0; step <= 100; step += 1) {
                const unit = step / 100;
                const theta = spin + arm * TAU / arms + sign * unit * TAU * 1.55;
                const point = polar(theta, 6 + unit * r * 0.9);
                dot(context, point.x, point.y, 2, c[(arm + (sign === 1 ? 1 : 2)) % c.length], 0.8 * (sign === 1 ? 1 : 0.55));
            }
        }
    }
    dot(context, CX, CY, 4, c[0], 1);
};

const rotateProject = (point, angle, tilt, radius) => {
    const cy = Math.cos(angle);
    const sy = Math.sin(angle);
    const x = point[0] * cy + point[2] * sy;
    const z = -point[0] * sy + point[2] * cy;
    const y = point[1] * Math.cos(tilt) - z * Math.sin(tilt);
    return { x: CX + x * radius, y: CY + y * radius };
};

const drawPrism = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe) * 0.52;
    const cube = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z])));
    const projected = cube.map((point) => rotateProject(point, angle * turns(recipe) + recipe.tilt, 0.48 + 0.12 * Math.sin(angle), r));
    for (let first = 0; first < cube.length; first += 1) {
        for (let second = first + 1; second < cube.length; second += 1) {
            const differing = cube[first].filter((coordinate, index) => coordinate !== cube[second][index]).length;
            if (differing !== 1) continue;
            line(context, projected[first].x, projected[first].y, projected[second].x, projected[second].y, c[(first + second) % 2 + 1], 0.9, 2);
        }
        dot(context, projected[first].x, projected[first].y, 2, c[0], 0.95);
    }
    const innerRadius = r * 0.42;
    const inner = cube.map((point) => rotateProject(point, -angle * turns(recipe), 0.6, innerRadius));
    for (let first = 0; first < cube.length; first += 1) {
        for (let second = first + 1; second < cube.length; second += 1) {
            if (cube[first].filter((coordinate, index) => coordinate !== cube[second][index]).length === 1) {
                line(context, inner[first].x, inner[first].y, inner[second].x, inner[second].y, c[0], 0.45, 1);
            }
        }
    }
};

const drawLightning = (context, recipe, angle) => {
    const c = colors(recipe); const branches = clamp(Math.round(points(recipe) / 2) + 2, 4, 6); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    const build = (theta, sign) => {
        let previous = polar(theta, 6);
        for (let segment = 1; segment <= 11; segment += 1) {
            const distance = segment / 11 * r;
            const jog = Math.sin(segment * 2.7 + angle * 3 + segment * sign) * (2 + segment * 0.4) * sign;
            const next = polar(theta + jog / Math.max(6, distance), distance);
            line(context, previous.x, previous.y, next.x, next.y, c[segment % 3], 0.82, 2);
            previous = next;
        }
        dot(context, previous.x, previous.y, 2, c[0], 0.95);
    };
    for (let branch = 0; branch < branches; branch += 1) {
        const base = branch * TAU / branches + spin;
        build(base, 1);
        build(base + Math.PI, -1);
    }
    dot(context, CX, CY, 4, c[0], 1);
};

const drawWaves = (context, recipe, angle) => {
    const c = colors(recipe); const p = points(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let ring = 0; ring < 3; ring += 1) {
        for (let step = 0; step <= 200; step += 1) {
            const theta = (step / 200) * TAU;
            const dist = r * (0.42 + ring * 0.28) + Math.sin(theta * p + spin + ring) * 5;
            const point = polar(theta, dist);
            dot(context, point.x, point.y, ring === 2 ? 2 : 1, c[(ring + 1) % c.length], 0.6 + ring * 0.1);
        }
    }
    polygon(context, p, r * 0.18, spin, c[0], 0.8, 2);
};

const drawStarburst = (context, recipe, angle) => {
    const c = colors(recipe); const rays = Math.max(8, points(recipe)); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let i = 0; i < rays; i += 1) {
        const theta = i * TAU / rays + spin;
        const length = r * (i % 2 ? 0.66 : 1) * (0.92 + 0.08 * Math.cos(angle * 2 + i));
        const from = polar(theta, 10); const to = polar(theta, length);
        line(context, from.x, from.y, to.x, to.y, c[i % 3], 0.9, i % 2 ? 1 : 2);
        dot(context, to.x, to.y, 3, c[0], 0.98);
    }
    ringDot(context, 11, c[1], 0.92, 2);
    dot(context, CX, CY, 5, c[0], 1);
};

const drawSunwheel = (context, recipe, angle) => {
    const c = colors(recipe); const flames = Math.max(8, points(recipe)); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    ringDot(context, r * 0.42, c[0], 0.94, 2);
    ringDot(context, r * 0.28, c[2], 0.8, 2);
    for (let f = 0; f < flames; f += 1) {
        const theta = f * TAU / flames + spin;
        const from = polar(theta, r * 0.42); const to = polar(theta, r * 0.92);
        line(context, from.x, from.y, to.x, to.y, c[f % 2 + 1], 0.88, 2);
        const wave = polar(theta + 0.3, r * (0.5 + 0.3 * Math.sin(angle + f)));
        line(context, from.x, from.y, wave.x, wave.y, c[(f + 1) % c.length], 0.6, 1);
    }
    dot(context, CX, CY, 5, c[0], 1);
};

const drawEclipse = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe) * 0.66; const glint = angle * turns(recipe) + 0.37;
    ringDot(context, r + 4, c[0], 0.95, 3);
    for (let step = 0; step <= 120; step += 1) {
        const theta = (step / 120) * TAU - glint;
        const wave = Math.sin(theta * 11) * 2;
        const point = polar(theta, r + 11 + wave);
        dot(context, point.x, point.y, 1, c[1], 0.5);
    }
    const g = polar(glint, r + 3);
    dot(context, g.x, g.y, 3, c[0], 1);
    for (let j = 0; j < 8; j += 1) {
        const t = j * TAU / 8 + glint;
        dot(context, CX + Math.cos(t) * (r + 17), CY + Math.sin(t) * (r + 17), 2, c[1], 0.7);
    }
    dot(context, CX, CY, 3, c[4], 0.85);
};

const drawBlackhole = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    ellipse(context, CX, CY, r, r * 0.3, recipe.tilt, c[1], 0.9, 3);
    ellipse(context, CX, CY, r * 0.72, r * 0.24, recipe.tilt, c[0], 0.75, 1);
    ringDot(context, r * 0.24, c[3], 0.9, 3);
    for (let arm = 0; arm < 2; arm += 1) {
        const theta = spin + arm * Math.PI;
        line(context, CX, CY, CX + Math.cos(theta) * r * 0.92, CY + Math.sin(theta) * r * 0.28 * 0.92, c[arm + 1], 0.8, 2);
        line(context, CX, CY, CX - Math.cos(theta) * r * 0.92, CY - Math.sin(theta) * r * 0.28 * 0.92, c[arm + 1], 0.8, 2);
    }
    dot(context, CX, CY, 10, c[4], 1);
};

const drawComet = (context, recipe, angle) => {
    const c = colors(recipe); const t = angle * turns(recipe) + 0.37; const r = motifRadius(recipe);
    const drawOne = (theta) => {
        const head = polar(theta, r * 0.72);
        const vx = Math.cos(theta); const vy = Math.sin(theta);
        for (let trail = 0; trail < 3; trail += 1) {
            const length = 24 + trail * 10;
            for (let step = 0; step <= 50; step += 1) {
                const unit = step / 50;
                const lx = -unit * length;
                const ly = Math.sin(unit * Math.PI) * trail * 3;
                const x = head.x + lx * vx - ly * vy;
                const y = head.y + lx * vy + ly * vx;
                dot(context, x, y, trail ? 1 : 2, c[trail % 3], 0.9 - trail * 0.15);
            }
        }
        dot(context, head.x, head.y, 5, c[0], 1);
        ellipse(context, head.x, head.y, 6, 6, 0, c[1], 0.85, 2);
    };
    drawOne(t);
    drawOne(t + Math.PI);
    ringDot(context, 10, c[2], 0.9, 2);
};

const drawNova = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe);
    for (let wave = 0; wave < 3; wave += 1) {
        const radius = r * (0.3 + wave * 0.24) + Math.sin(angle + wave * TAU / 3) * 4;
        for (let step = 0; step <= Math.max(60, Math.round(radius * 3)); step += 1) {
            const theta = (step / Math.max(1, Math.round(radius * 3))) * TAU;
            const point = polar(theta, radius);
            dot(context, point.x, point.y, wave === 0 ? 3 : 2, c[wave], 0.7 + wave * 0.08);
        }
    }
    for (let ray = 0; ray < 16; ray += 1) {
        const theta = ray * TAU / 16 + recipe.tilt;
        const from = polar(theta, r * 0.66);
        const to = polar(theta, r * (0.94 + 0.05 * Math.sin(angle * 2 + ray)));
        line(context, from.x, from.y, to.x, to.y, c[ray % 3], 0.78, 1);
    }
    dot(context, CX, CY, 5, c[0], 1);
};

const drawPentagram = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37; const sides = 5;
    ringDot(context, r, c[2], 0.55, 1);
    const vertices = Array.from({ length: sides }, (_, i) => polar(-Math.PI / 2 + i * TAU / sides + spin, r * 0.85));
    for (let i = 0; i < sides; i += 1) {
        const a = vertices[i]; const b = vertices[(i + 2) % sides];
        line(context, a.x, a.y, b.x, b.y, c[1], 0.9, 2);
        dot(context, a.x, a.y, 2, c[0], 1);
    }
    ringDot(context, r * 0.24, c[0], 0.55, 1);
    dot(context, CX, CY, 3, c[0], 1);
};

const drawHexagram = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    polygon(context, 3, r * 0.8, spin - Math.PI / 2, c[1], 0.9, 2);
    polygon(context, 3, r * 0.8, -spin + Math.PI / 2, c[0], 0.84, 2);
    ringDot(context, r * 0.4, c[2], 0.66, 1);
    for (let i = 0; i < 6; i += 1) {
        const point = polar(i * TAU / 6 + spin, r);
        dot(context, point.x, point.y, 2, c[0], 0.9);
    }
    dot(context, CX, CY, 3, c[0], 1);
};

const drawRunicCross = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let arm = 0; arm < 4; arm += 1) {
        const theta = arm * Math.PI / 2 + spin;
        const from = polar(theta, 10); const to = polar(theta, r);
        line(context, from.x, from.y, to.x, to.y, c[1], 0.95, 3);
        for (let tick = 1; tick <= 3; tick += 1) {
            const center = polar(theta, 16 + tick * 11);
            const dx = Math.cos(theta + Math.PI / 2) * (tick % 2 ? 5 : 3);
            const dy = Math.sin(theta + Math.PI / 2) * (tick % 2 ? 5 : 3);
            line(context, center.x - dx, center.y - dy, center.x + dx, center.y + dy, c[0], 0.75, 1);
        }
        dot(context, to.x, to.y, 2, c[0], 1);
    }
    polygon(context, 4, 12, -spin, c[2], 0.8, 2);
    dot(context, CX, CY, 3, c[0], 1);
};

const drawClockwork = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    ringDot(context, r * 0.72, c[1], 0.88, 2);
    ringDot(context, r * 0.42, c[2], 0.75, 2);
    for (let tooth = 0; tooth < 16; tooth += 1) {
        const theta = tooth * TAU / 16 + spin;
        const from = polar(theta, r * 0.68); const to = polar(theta, r * 0.88);
        line(context, from.x, from.y, to.x, to.y, c[tooth % 2], 0.88, 3);
    }
    const hand = polar(spin, r * 0.34); const short = polar(-spin * 2, r * 0.22);
    line(context, CX, CY, hand.x, hand.y, c[0], 1, 2);
    line(context, CX, CY, short.x, short.y, c[1], 0.9, 2);
    dot(context, CX, CY, 3, c[0], 1);
};

const drawRadar = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (const scale of [0.33, 0.62, 0.92]) ringDot(context, r * scale, c[2], 0.45 + scale * 0.3, 1);
    line(context, CX - r, CY, CX + r, CY, c[3], 0.6, 1);
    line(context, CX, CY - r, CX, CY + r, c[3], 0.6, 1);
    const beams = Math.max(4, points(recipe));
    for (let beam = 0; beam < beams; beam += 1) {
        const theta = spin - beam * TAU / beams;
        const point = polar(theta, r);
        line(context, CX, CY, point.x, point.y, c[beam % 2], 0.85, 1);
        dot(context, point.x, point.y, 2, c[0], 0.9);
    }
    dot(context, CX, CY, 3, c[0], 1);
};

const drawPortal = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let layer = 0; layer < 2; layer += 1) {
        ellipse(context, CX, CY, r * (0.42 + layer * 0.16), r * (0.9 - layer * 0.08), Math.sin(angle + layer) * 0.1, c[layer], 0.9 - layer * 0.15, 2);
    }
    const dots = Math.max(6, points(recipe));
    for (let i = 0; i < dots; i += 1) {
        const theta = i * TAU / dots + spin;
        const x = CX + Math.cos(theta) * r * 0.48;
        const y = CY + Math.sin(theta) * r * 0.82;
        dot(context, x, y, 3, c[0], 0.85);
    }
    line(context, CX - r * 0.45, CY + r * 0.78, CX + r * 0.45, CY + r * 0.78, c[1], 0.85, 2);
    dot(context, CX, CY, 3, c[2], 1);
};

const drawTetrahedron = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe) * 0.6;
    const vertices = [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]]
        .map((point) => rotateProject(point, angle * turns(recipe) + recipe.tilt, 0.5, r));
    for (let i = 0; i < 4; i += 1) {
        for (let j = i + 1; j < 4; j += 1) line(context, vertices[i].x, vertices[i].y, vertices[j].x, vertices[j].y, c[(i + j) % 3], 0.84, 2);
        dot(context, vertices[i].x, vertices[i].y, 2, c[0], 1);
    }
};

const drawOctahedron = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe) * 0.64;
    const raw = [[0, -1.35, 0], [0, 1.35, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]];
    const v = raw.map((point) => rotateProject(point, angle * turns(recipe), 0.28 + 0.22 * Math.sin(angle), r));
    for (let i = 2; i < 6; i += 1) {
        for (const apex of [0, 1]) line(context, v[i].x, v[i].y, v[apex].x, v[apex].y, c[i % 3], 0.86, 2);
        const next = 2 + (i - 1) % 4;
        line(context, v[i].x, v[i].y, v[next].x, v[next].y, c[1], 0.72, 1);
    }
    for (const point of v) dot(context, point.x, point.y, 2, c[0], 0.95);
};

const drawCrystalBloom = (context, recipe, angle) => {
    const c = colors(recipe); const p = points(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let shard = 0; shard < p; shard += 1) {
        const theta = shard * TAU / p + spin;
        const inner = polar(theta, 10); const tip = polar(theta, r * (shard % 2 ? 0.78 : 1));
        const left = polar(theta - 0.14, r * 0.4); const right = polar(theta + 0.14, r * 0.4);
        line(context, inner.x, inner.y, left.x, left.y, c[2], 0.8, 1);
        line(context, left.x, left.y, tip.x, tip.y, c[0], 0.94, 2);
        line(context, tip.x, tip.y, right.x, right.y, c[1], 0.92, 2);
        line(context, right.x, right.y, inner.x, inner.y, c[2], 0.7, 1);
    }
    dot(context, CX, CY, 4, c[0], 1);
};

const drawCrystalCage = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    const top = polar(-Math.PI / 2 + spin, r); const bottom = polar(Math.PI / 2 + spin, r);
    const left = polar(Math.PI + spin, r * 0.7); const right = polar(spin, r * 0.7);
    const corners = [top, right, bottom, left];
    for (let i = 0; i < 4; i += 1) {
        const next = corners[(i + 1) % 4];
        line(context, corners[i].x, corners[i].y, next.x, next.y, c[1], 0.92, 2);
        line(context, corners[i].x, corners[i].y, CX, CY, c[0], 0.65, 1);
    }
    line(context, top.x, top.y, bottom.x, bottom.y, c[2], 0.55, 1);
    line(context, left.x, left.y, right.x, right.y, c[2], 0.55, 1);
    polygon(context, 4, r * 0.34, -spin, c[0], 0.88, 2);
};

const drawShuriken = (context, recipe, angle) => {
    const c = colors(recipe); const p = points(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    const count = Math.max(6, p);
    const vertices = [];
    for (let i = 0; i < count; i += 1) vertices.push(polar(i * TAU / count + spin, i % 2 ? r * 0.26 : r));
    for (let i = 0; i < vertices.length; i += 1) {
        const a = vertices[i]; const b = vertices[(i + 1) % vertices.length];
        line(context, a.x, a.y, b.x, b.y, c[i % 3], 0.9, 3);
    }
    ringDot(context, 9, c[0], 0.95, 2);
    dot(context, CX, CY, 4, c[4], 1);
};

const drawDaisy = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const spin = angle;
    for (let petal = 0; petal < 8; petal += 1) {
        const theta = petal * TAU / 8 + spin;
        const center = polar(theta, r * 0.48);
        leaf(context, center.x, center.y, theta, r * 0.82, 7, c[petal % 2], 0.88, 2);
    }
    ringDot(context, 10, c[2], 0.95, 3);
    dot(context, CX, CY, 4, c[0], 1);
};

const drawRose = (context, recipe, angle) => {
    const c = colors(recipe); const p = points(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let curl = 0; curl < p; curl += 1) {
        for (let step = 0; step <= 90; step += 1) {
            const unit = step / 90;
            const theta = curl * TAU / p + spin + unit * Math.PI * 1.1;
            const point = polar(theta, 4 + unit * r * (0.48 + curl * 0.05));
            dot(context, point.x, point.y, 2, c[curl % c.length], 0.85);
        }
    }
    dot(context, CX, CY, 4, c[0], 1);
};

const drawLotus = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const sway = angle;
    for (let layer = 0; layer < 2; layer += 1) {
        const count = layer ? 10 : 7;
        for (let petal = 0; petal < count; petal += 1) {
            const theta = -Math.PI / 2 + petal * TAU / count + sway;
            const length = r * (layer ? 1 : 0.75);
            const base = { x: CX, y: 92 + layer * 6 };
            leaf(context, base.x + Math.cos(theta) * length * 0.3, base.y + Math.sin(theta) * length * 0.3,
                theta, length, layer ? 7 : 10, c[(petal + layer) % c.length], 0.82, 2);
        }
    }
    dot(context, CX, CY, 4, c[0], 1);
};

const drawVine = (context, recipe, angle) => {
    const c = colors(recipe); const count = Math.max(6, points(recipe)); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let i = 0; i < count; i += 1) {
        const unit = (i + 1) / count;
        const theta = spin + unit * TAU * 1.6;
        const center = polar(theta, 8 + unit * r * 0.85);
        leaf(context, center.x, center.y, theta + Math.PI / 2, 10 + unit * 9, 4 + unit * 2, c[i % c.length], 0.84, 2);
    }
    dot(context, CX, CY, 3, c[0], 0.9);
};

const drawThornRing = (context, recipe, angle) => {
    const c = colors(recipe); const p = points(recipe); const r = motifRadius(recipe) * 0.72; const spin = angle * turns(recipe) + 0.37;
    ringDot(context, r, c[2], 0.9, 3);
    ringDot(context, r * 0.66, c[1], 0.6, 1);
    for (let thorn = 0; thorn < p; thorn += 1) {
        const theta = thorn * TAU / p + spin;
        const from = polar(theta - 0.09, r);
        const tip = polar(theta, r + 15);
        const to = polar(theta + 0.09, r);
        line(context, from.x, from.y, tip.x, tip.y, c[thorn % c.length], 0.9, 2);
        line(context, tip.x, tip.y, to.x, to.y, c[thorn % c.length], 0.9, 2);
    }
    dot(context, CX, CY, 3, c[0], 1);
};

// -----------------------------------------------------------------------------
// Elemental Orbs — reference-inspired symmetrical designs.
// -----------------------------------------------------------------------------
const drawSoap = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let j = 0; j < 4; j += 1) {
        const theta = spin + j * TAU / 4;
        const point = polar(theta, r * 0.62);
        dot(context, point.x, point.y, 4, c[0], 0.3);
        dot(context, point.x, point.y, 2, c[0], 0.9);
        dot(context, point.x - 2, point.y - 2, 2, c[0], 0.5);
    }
    for (let j = 0; j < 4; j += 1) {
        const theta = j * TAU / 4 + Math.PI / 4 + angle;
        const point = polar(theta, r * 0.42);
        dot(context, point.x, point.y, 2, c[0], 0.95);
        dot(context, point.x - 3, point.y, 1, c[0], 0.6);
        dot(context, point.x + 3, point.y, 1, c[0], 0.6);
        dot(context, point.x, point.y - 3, 1, c[0], 0.6);
        dot(context, point.x, point.y + 3, 1, c[0], 0.6);
    }
    dot(context, CX, CY, 3, c[0], 0.9);
};

const drawPlasmaOrb = (context, recipe, angle) => {
    const c = colors(recipe); const p = points(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    const ribbon = (side) => {
        for (let step = 0; step <= 140; step += 1) {
            const t = (step / 140) * 2 - 1;
            let x = t * r * 0.72;
            let y = Math.sin(t * Math.PI) * r * 0.34 * side;
            const rx = x * Math.cos(spin) - y * Math.sin(spin);
            const ry = x * Math.sin(spin) + y * Math.cos(spin);
            dot(context, CX + rx, CY + ry, 2, c[1], 0.85);
        }
    };
    ribbon(1);
    ribbon(-1);
    for (let j = 0; j < p; j += 1) {
        const theta = j * TAU / p + spin;
        const point = polar(theta, r * 0.34);
        dot(context, point.x, point.y, 3, c[0], 0.9);
    }
    ringDot(context, r * 0.16, c[3], 0.85, 2);
};

const drawVapor = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    const plume = (side) => {
        for (let step = 0; step <= 100; step += 1) {
            const unit = step / 100;
            const rise = unit * r * 1.05;
            const curl = Math.sin(unit * TAU * 1.5) * (5 + unit * 9);
            let lx = side * (r * 0.26 * (1 - unit) + curl);
            let ly = -rise + Math.cos(unit) * 2;
            const rot = spin + side * 0.15;
            const x = CX + lx * Math.cos(rot) - ly * Math.sin(rot);
            const y = CY + lx * Math.sin(rot) + ly * Math.cos(rot);
            dot(context, x, y, 2, c[2], 0.55 + unit * 0.3);
        }
    };
    plume(-1);
    plume(1);
    for (let j = 0; j < 2; j += 1) {
        const side = j === 0 ? -1 : 1;
        const point = polar(-Math.PI / 2 + side * 0.15 + Math.sin(angle + j) * 0.2, r * 0.5 + j * 6);
        dot(context, point.x, point.y, 3, c[0], 0.85);
    }
    ringDot(context, r * 0.15, c[3], 0.8, 2);
};

const drawLight = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let j = 0; j < 8; j += 1) {
        const theta = j * TAU / 8;
        const from = polar(theta, 8); const to = polar(theta, 14);
        line(context, from.x, from.y, to.x, to.y, c[0], 0.95, 2);
    }
    dot(context, CX, CY, 4, c[0], 1);
    for (let j = 0; j < 8; j += 1) {
        const theta = j * TAU / 8 + spin * 0.5;
        const from = polar(theta, r * 0.62); const to = polar(theta, r);
        line(context, from.x, from.y, to.x, to.y, c[1], 0.8, 1);
        dot(context, to.x, to.y, 2, c[0], 0.9);
    }
    for (let j = 0; j < 4; j += 1) {
        const theta = j * TAU / 4 + angle;
        const point = polar(theta, r * 0.34);
        dot(context, point.x, point.y, 2, c[0], 0.7 + 0.3 * Math.cos(angle + j));
    }
};

const drawFireOrb = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    const tongue = (side) => {
        for (let step = 0; step <= 80; step += 1) {
            const unit = step / 80;
            const height = unit * r * 0.95;
            const wave = Math.sin(unit * TAU * 1.5 + side) * (2 + unit * 5) * side;
            const lx = side * (12 - unit * 10 + wave);
            const ly = -height;
            const x = CX + lx * Math.cos(spin) - ly * Math.sin(spin);
            const y = CY + lx * Math.sin(spin) + ly * Math.cos(spin);
            dot(context, x, y, unit > 0.5 ? 2 : 1, c[unit > 0.5 ? 0 : 1], 0.85);
        }
    };
    tongue(-1);
    tongue(1);
    for (let j = 0; j < 4; j += 1) {
        const side = j % 2 ? -1 : 1;
        const point = polar(-Math.PI / 2 + side * 0.15 + Math.sin(angle * 2 + j) * 0.2, r * 0.42 + j * 6);
        dot(context, point.x, point.y, 2, c[0], 0.85);
    }
    dot(context, CX, CY, 3, c[0], 0.9);
};

const drawSound = (context, recipe, angle) => {
    const c = colors(recipe); const p = points(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let band = 0; band < 3; band += 1) {
        const radius = r * 0.5 + band * 10;
        ellipse(context, CX, CY, radius, radius * 0.3, 0, c[band % c.length], 0.75 - band * 0.1, 2);
    }
    for (let j = 0; j < p; j += 1) {
        const theta = j * TAU / p + spin;
        const point = { x: CX + Math.cos(theta) * r * 0.85, y: CY + Math.sin(theta) * r * 0.3 * 0.85 };
        dot(context, point.x, point.y, 2, c[0], 0.9);
    }
    ringDot(context, 12, c[1], 0.85, 2);
    dot(context, CX, CY, 4, c[0], 1);
};

const drawMagma = (context, recipe, angle) => {
    const c = colors(recipe); const p = points(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let j = 0; j < p; j += 1) {
        const theta = j * TAU / p + spin;
        const from = polar(theta, r * 0.34);
        const jag = polar(theta + (j % 2 ? 0.18 : -0.18), r * 0.55);
        const to = polar(theta, r * 0.82);
        line(context, from.x, from.y, jag.x, jag.y, c[0], 0.6, 1);
        line(context, jag.x, jag.y, to.x, to.y, c[0], 0.6, 1);
    }
    for (let j = 0; j < p; j += 1) {
        const theta = j * TAU / p + spin + Math.PI / p;
        const point = polar(theta, r * 0.92);
        dot(context, point.x, point.y, 2, c[1], 0.75 + 0.25 * Math.sin(angle * 2 + j));
    }
    dot(context, CX, CY, 3, c[0], 0.9);
};

const drawIce = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let j = 0; j < 8; j += 1) {
        const theta = j * TAU / 8 + spin * 0.25;
        const from = polar(theta, 14); const to = polar(theta, r * 0.88);
        line(context, from.x, from.y, to.x, to.y, c[1], 0.85, 2);
        for (let k = 1; k <= 2; k += 1) {
            const t = theta + (k % 2 ? 0.32 : -0.32);
            const point = polar(t, r * (0.42 + k * 0.16));
            dot(context, point.x, point.y, 2, c[2], 0.7);
        }
    }
    for (let j = 0; j < 4; j += 1) {
        const theta = j * TAU / 4 + Math.PI / 4;
        line(context, CX, CY, CX + Math.cos(theta) * r * 0.5, CY + Math.sin(theta) * r * 0.5, c[0], 0.6, 1);
    }
    dot(context, CX, CY, 3, c[0], 1);
};

const drawElectricity = (context, recipe, angle) => {
    const c = colors(recipe); const p = points(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    const arc = (side) => {
        let previous = polar(-Math.PI / 2 + spin, r * 0.3);
        for (let segment = 1; segment <= 10; segment += 1) {
            const theta = -Math.PI / 2 + side * (segment / 10 * 0.9) + spin;
            const next = polar(theta, r * (0.35 + segment / 10 * 0.5));
            line(context, previous.x, previous.y, next.x, next.y, c[0], 0.85, 2);
            previous = next;
        }
    };
    arc(-1);
    arc(1);
    for (let j = 0; j < p; j += 1) {
        const theta = j * TAU / p + spin;
        const point = polar(theta, r * 0.42);
        dot(context, point.x, point.y, 2, c[1], 0.8);
    }
    for (let wave = 0; wave < 2; wave += 1) {
        for (let step = 0; step <= 90; step += 1) {
            const theta = (step / 90) * TAU + angle + wave;
            const point = polar(theta, 9 + wave * 7);
            dot(context, point.x, point.y, 2, c[2], 0.55 + wave * 0.1);
        }
    }
    dot(context, CX, CY, 4, c[0], 1);
};

const drawWater = (context, recipe, angle) => {
    const c = colors(recipe); const p = points(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let band = 0; band < 3; band += 1) {
        for (let step = 0; step <= 100; step += 1) {
            const unit = step / 100;
            const t = (unit - 0.5) * TAU;
            const x = CX + Math.cos(t) * r * 0.8;
            const y = CY + Math.sin(t) * r * (0.34 + band * 0.14) + Math.sin(t * 3 + spin + band) * (3 + band * 2);
            dot(context, x, y, 2, c[band % c.length], 0.75 - band * 0.1);
        }
    }
    ellipse(context, CX, CY, r * 0.82, 7, 0, c[1], 0.85, 2);
    for (let j = 0; j < p; j += 1) {
        const theta = j * TAU / p + spin;
        const point = polar(theta + Math.PI / 2, r * 0.55 + Math.sin(angle + j) * 4);
        dot(context, point.x, point.y, 2, c[0], 0.8);
    }
    dot(context, CX, CY, 3, c[0], 1);
};

const drawGravity = (context, recipe, angle) => {
    const c = colors(recipe); const p = points(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let step = 0; step <= 200; step += 1) {
        const theta = (step / 200) * TAU + spin;
        const point = polar(theta, r * 0.58);
        dot(context, point.x, point.y, 2, c[1], 0.85);
    }
    ringDot(context, r * 0.3, c[4], 0.6, 1);
    for (let j = 0; j < p; j += 1) {
        const theta = spin + j * TAU / p;
        const point = polar(theta, r * 0.42);
        dot(context, point.x, point.y, 3, c[0], 0.85);
        dot(context, point.x, point.y, 1, c[2], 1);
    }
    for (let j = 0; j < p; j += 1) {
        const theta = j * TAU / p + spin;
        const from = polar(theta, r * 0.82);
        const to = polar(theta, r * 0.9);
        line(context, from.x, from.y, to.x, to.y, c[1], 0.5, 1);
    }
    dot(context, CX, CY, 2, c[4], 0.55);
};

// -----------------------------------------------------------------------------
// Motion & space.
// -----------------------------------------------------------------------------
const drawHelix = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const flow = angle * turns(recipe) + 0.37;
    for (let side = 0; side < 2; side += 1) {
        for (let step = 0; step <= 140; step += 1) {
            const unit = step / 140;
            const y = 22 + unit * 116;
            const x = Math.sin(unit * TAU * 2 + flow + side * Math.PI) * r * 0.42;
            dot(context, CX + x, y, side ? 1 : 2, c[side], side ? 0.5 : 0.9);
        }
    }
    dot(context, CX, CY, 3, c[0], 1);
};

const drawDna = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const flow = angle * turns(recipe) + 0.37;
    for (let side = 0; side < 2; side += 1) {
        for (let step = 0; step <= 130; step += 1) {
            const unit = step / 130;
            const y = 26 + unit * 108;
            const x = Math.sin(unit * TAU * 2.4 + flow + side * Math.PI) * r * 0.36;
            dot(context, CX + x, y, 2, c[side], 0.9);
        }
    }
    for (let rung = 0; rung <= 10; rung += 1) {
        const unit = rung / 10;
        const shift = Math.sin(unit * TAU * 2.4 + flow) * r * 0.36;
        const y = 26 + unit * 108;
        line(context, CX - shift, y, CX + shift, y, c[2], 0.5, 1);
        dot(context, CX + shift, y, 2, c[0], 0.85);
    }
    dot(context, CX, CY, 3, c[0], 1);
};

const drawTunnel = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    for (let depth = 0; depth < 5; depth += 1) {
        const radius = r * (0.2 + depth * 0.17) + Math.sin(angle + depth) * 1.5;
        polygon(context, 4, radius, spin * (depth % 2 ? -1 : 1) * 0.4 + Math.PI / 4, c[depth % c.length], 0.6 + depth * 0.06, 2);
    }
    for (let corner = 0; corner < 4; corner += 1) {
        const from = polar(corner * Math.PI / 2 + Math.PI / 4, r * 0.2);
        const to = polar(corner * Math.PI / 2 + Math.PI / 4, r * 0.92);
        line(context, from.x, from.y, to.x, to.y, c[2], 0.45, 1);
    }
    dot(context, CX, CY, 3, c[0], 1);
};

const drawLissajous = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe);
    for (let trace = 0; trace < 2; trace += 1) {
        for (let step = 0; step <= 300; step += 1) {
            const unit = step / 300;
            const theta = unit * TAU;
            const x = Math.sin(theta * 3 + angle + trace * 0.1) * r;
            const y = Math.sin(theta * 2 + angle * 2 + trace * 0.1) * r * 0.85;
            dot(context, CX + x, CY + y, trace ? 1 : 2, c[trace], trace ? 0.5 : 0.9);
        }
    }
    dot(context, CX, CY, 3, c[0], 0.8);
};

const drawInfinity = (context, recipe, angle) => {
    const c = colors(recipe); const r = motifRadius(recipe); const spin = angle * turns(recipe) + 0.37;
    const cs = Math.cos(spin);
    const sn = Math.sin(spin);
    for (let step = 0; step <= 300; step += 1) {
        const unit = step / 300;
        const theta = unit * TAU;
        const denominator = 1 + Math.cos(theta) ** 2;
        let x = Math.sin(theta) * r / denominator * 1.15;
        let y = Math.sin(theta * 2) * r / denominator * 0.75;
        const point = {
            x: CX + x * cs - y * sn,
            y: CY + x * sn + y * cs
        };
        dot(context, point.x, point.y, 2, c[1], 0.92);
    }
    const marker = { x: CX + Math.cos(spin) * r * 0.5, y: CY + Math.sin(spin) * r * 0.28 };
    dot(context, marker.x, marker.y, 3, c[0], 1);
    dot(context, CX, CY, 3, c[0], 0.8);
};

// -----------------------------------------------------------------------------
// Arcade & particles.
// -----------------------------------------------------------------------------
const drawGlitch = (context, recipe, angle) => {
    const c = colors(recipe); const bars = 14;
    for (let bar = 0; bar < bars; bar += 1) {
        const y = 34 + bar * 8;
        const shift = Math.sin(angle * (bar % 3 + 1) + bar * 2) * 5;
        const width = 20 + (bar % 3) * 12;
        for (const side of [-1, 1]) {
            const x = CX + side * (30 + shift);
            line(context, x - width / 2, y, x + width / 2, y, c[bar % 3], 0.75, bar % 4 === 0 ? 3 : 1);
        }
    }
    for (let j = 0; j < 4; j += 1) {
        const theta = j * TAU / 4;
        const point = polar(theta, 26);
        dot(context, point.x, point.y, 3, c[0], 0.9);
    }
};

const drawLattice = (context, recipe, angle) => {
    const c = colors(recipe); const grid = Math.max(3, Math.min(7, points(recipe))); const spin = angle * 0.25;
    const span = 104;
    const step = span / Math.max(1, grid - 1);
    const start = CX - span / 2;
    const cs = Math.cos(spin);
    const sn = Math.sin(spin);
    for (let row = 0; row < grid; row += 1) {
        for (let col = 0; col < grid; col += 1) {
            const lx = col * step - span / 2;
            const ly = row * step - span / 2;
            const x = CX + lx * cs - ly * sn;
            const y = CY + lx * sn + ly * cs;
            dot(context, x, y, 3, c[(row + col) % c.length], 0.8);
            dot(context, x, y, 1, c[0], 1);
        }
    }
    dot(context, CX, CY, 4, c[0], 1);
};

const drawChecker = (context, recipe, angle) => {
    const c = colors(recipe); const beat = Math.sin(angle * 2);
    for (let row = -3; row <= 3; row += 1) {
        for (let col = -3; col <= 3; col += 1) {
            if ((row + col) % 2) continue;
            const distance = Math.hypot(row, col);
            if (distance > 3.6) continue;
            const wave = Math.sin(distance * 2 - angle * turns(recipe));
            dot(context, CX + col * 13, CY + row * 13, 3, c[Math.floor(distance) % c.length], 0.45 + 0.45 * Math.abs(wave));
        }
    }
    polygon(context, 4, 50, Math.PI / 4, c[1], 0.36, 1);
    dot(context, CX, CY, 3, c[0], 1);
};

const drawSparks = (context, recipe, angle) => {
    const c = colors(recipe); const pairs = Math.max(5, points(recipe));
    for (let s = 0; s < pairs; s += 1) {
        const theta = s * TAU / pairs + angle;
        const from = polar(theta, 10);
        const to = polar(theta, 42);
        const back = polar(theta + Math.PI, 42);
        const alpha = 0.6 + 0.3 * Math.sin(angle * 2 + s);
        const size = s % 5 === 0 ? 2 : 1;
        line(context, from.x, from.y, to.x, to.y, c[s % c.length], alpha, size);
        line(context, from.x, from.y, back.x, back.y, c[s % c.length], alpha, size);
    }
    dot(context, CX, CY, 4, c[0], 1);
};

const drawChain = (context, recipe, angle) => {
    const c = colors(recipe); const links = Math.max(6, points(recipe)); const spin = angle * turns(recipe) + 0.37;
    const r = motifRadius(recipe) * 0.62;
    for (let link = 0; link < links; link += 1) {
        const theta = link * TAU / links + spin;
        const center = polar(theta, r);
        ellipse(context, center.x, center.y, 11, 6, theta, c[link % c.length], 0.88, 2);
        dot(context, center.x, center.y, 2, c[0], 0.85);
    }
    ringDot(context, 13, c[2], 0.6, 1);
    dot(context, CX, CY, 3, c[0], 1);
};

// -----------------------------------------------------------------------------
// Low-level geometry helpers used by the renderers above.
// -----------------------------------------------------------------------------
const line = (context, ax, ay, bx, by, color, alpha = 1, size = 2) => {
    const length = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(length / 1.5));
    for (let index = 0; index <= steps; index += 1) {
        const t = index / steps;
        dot(context, ax + (bx - ax) * t, ay + (by - ay) * t, size, color, alpha);
    }
};

const curve = (context, count, pointAt, color, alpha, size) => {
    for (let index = 0; index < count; index += 1) {
        const point = pointAt(index / count);
        dot(context, point.x, point.y, size, color, alpha);
    }
};

const polygon = (context, sides, radius, rotation, color, alpha, size) => {
    for (let side = 0; side < sides; side += 1) {
        const from = polar(rotation + side * TAU / sides, radius);
        const to = polar(rotation + (side + 1) * TAU / sides, radius);
        line(context, from.x, from.y, to.x, to.y, color, alpha, size);
    }
};

const ellipse = (context, cx, cy, rx, ry, rotation, color, alpha = 0.8, size = 2) => {
    for (let step = 0; step <= Math.max(40, Math.round((rx + ry) * 2)); step += 1) {
        const theta = (step / Math.max(1, Math.round((rx + ry) * 2))) * TAU;
        const x = Math.cos(theta) * rx;
        const y = Math.sin(theta) * ry;
        const point = {
            x: cx + x * Math.cos(rotation) - y * Math.sin(rotation),
            y: cy + x * Math.sin(rotation) + y * Math.cos(rotation)
        };
        dot(context, point.x, point.y, size, color, alpha);
    }
};

// -----------------------------------------------------------------------------
// Symmetric orbiting motes: deterministic rings (k-fold, centrally symmetric).
// -----------------------------------------------------------------------------
const buildMotes = (recipe, random) => {
    const countBase = points(recipe);
    const m = Math.max(6, Math.min(12, countBase));
    const mEven = m - (m % 2);
    const rings = Math.ceil(20 / mEven);
    const palette = colors(recipe);
    const baseRadius = motifRadius(recipe);
    const motes = [];
    for (let ring = 0; ring < rings; ring += 1) {
        const radius = baseRadius * (0.5 + ring * 0.22);
        const speed = ring % 2 === 0 ? 1 : -1;
        const color = Math.floor(random() * Math.min(4, palette.length));
        const size = random() > 0.8 ? 2 : 1;
        const phase = random() * TAU;
        const wobble = 1 + random() * 3;
        for (let j = 0; j < mEven; j += 1) {
            motes.push({
                phase: phase + j * TAU / mEven,
                radius,
                wobble,
                speed,
                size,
                color,
                shape: 'square'
            });
        }
    }
    return motes;
};

const drawMotes = (context, model, angle) => {
    const { recipe, motes } = model;
    const c = colors(recipe);
    const spin = angle * turns(recipe) + 0.37;
    for (const mote of motes) {
        const motion = spin * mote.speed + mote.phase;
        const radius = mote.radius + Math.sin(angle * 2 + mote.phase) * mote.wobble;
        const point = polar(motion, radius);
        const shimmer = 0.55 + 0.45 * Math.sin(angle * (mote.speed + 1) + mote.phase);
        dot(context, point.x, point.y, mote.size, c[mote.color], shimmer * pulse(recipe, angle));
    }
};

const MOTIF_RENDERERS = Object.freeze({
    mandala: drawMandala, sigil: drawSigil, orbit: drawOrbit, spiral: drawSpiral,
    prism: drawPrism, lightning: drawLightning, waves: drawWaves,
    starburst: drawStarburst, sunwheel: drawSunwheel, eclipse: drawEclipse,
    blackhole: drawBlackhole, comet: drawComet, nova: drawNova,
    pentagram: drawPentagram, hexagram: drawHexagram, runicCross: drawRunicCross,
    clockwork: drawClockwork, radar: drawRadar, portal: drawPortal,
    tetrahedron: drawTetrahedron, octahedron: drawOctahedron, crystalBloom: drawCrystalBloom,
    crystalCage: drawCrystalCage, shuriken: drawShuriken,
    daisy: drawDaisy, rose: drawRose, lotus: drawLotus,
    vine: drawVine, thornRing: drawThornRing,
    soap: drawSoap, plasmaOrb: drawPlasmaOrb, vapor: drawVapor,
    light: drawLight, fireOrb: drawFireOrb, sound: drawSound,
    magma: drawMagma, ice: drawIce, electricity: drawElectricity,
    water: drawWater, gravity: drawGravity,
    helix: drawHelix, dna: drawDna, tunnel: drawTunnel,
    lissajous: drawLissajous, infinity: drawInfinity,
    glitch: drawGlitch, lattice: drawLattice, checker: drawChecker,
    sparks: drawSparks, chain: drawChain
});

// Sanity check: every registered motif has a renderer.
for (const motif of Object.keys(LOOP_MOTIFS)) {
    if (!Object.hasOwn(MOTIF_RENDERERS, motif) && !isSpriteMotif(motif)) {
        throw new Error(`Missing renderer for motif '${motif}'`);
    }
}

export const createLoopArtModel = (recipe) => {
    const random = randomFromSeed(recipe.seed ^ 0x715a47c3);
    const motes = buildMotes(recipe, random);
    return { recipe, motes };
};

export const drawLoopArt = (context, model, time) => {
    const { recipe } = model;
    const phase = ((time / recipe.duration) % 1 + 1) % 1;
    const angle = ease(phase) * TAU;
    const motif = Object.hasOwn(LOOP_MOTIFS, recipe.motif) ? recipe.motif : 'mandala';

    resetDrawState(context);
    if (isSpriteMotif(motif)) {
        drawSpriteMotif(context, recipe, motif, angle);
        resetDrawState(context);
        return;
    }
    drawOrbCore(context, recipe, angle, coreStyle(motif));
    MOTIF_RENDERERS[motif](context, recipe, angle);
    drawMotes(context, model, angle);
    context.globalAlpha = 1;
};
