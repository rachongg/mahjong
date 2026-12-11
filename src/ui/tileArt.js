/**
 * Tile artwork as inline SVG strings (60×80 face). Colors come from CSS classes so the
 * tiles follow the light/dark theme.
 */
import { tileName, FACE_DOWN } from "../core/tiles.js";

const NUMS = "一二三四五六七八九";
const WINDS = "東南西北";

function pip(x, y, r, c) {
  return `<circle cx="${x}" cy="${y}" r="${r}" class="s-${c}" stroke-width="${(r * 0.34).toFixed(1)}"/><circle cx="${x}" cy="${y}" r="${(r * 0.4).toFixed(1)}" class="f-${c}"/>`;
}
const DOTS = {
  2: [
    [30, 22, 9, "g"],
    [30, 54, 9, "b"],
  ],
  3: [
    [16, 17, 8, "b"],
    [30, 38, 8, "r"],
    [44, 59, 8, "g"],
  ],
  4: [
    [18, 22, 9, "b"],
    [42, 22, 9, "g"],
    [18, 54, 9, "g"],
    [42, 54, 9, "b"],
  ],
  5: [
    [17, 18, 8, "b"],
    [43, 18, 8, "g"],
    [30, 38, 8, "r"],
    [17, 58, 8, "g"],
    [43, 58, 8, "b"],
  ],
  6: [
    [19, 15, 7.5, "g"],
    [41, 15, 7.5, "g"],
    [19, 38, 7.5, "r"],
    [41, 38, 7.5, "r"],
    [19, 59, 7.5, "r"],
    [41, 59, 7.5, "r"],
  ],
  7: [
    [14, 12, 6.5, "g"],
    [30, 18, 6.5, "g"],
    [46, 24, 6.5, "g"],
    [19, 44, 6.5, "r"],
    [41, 44, 6.5, "r"],
    [19, 61, 6.5, "r"],
    [41, 61, 6.5, "r"],
  ],
  8: [
    [19, 11, 6.5, "b"],
    [41, 11, 6.5, "b"],
    [19, 27, 6.5, "b"],
    [41, 27, 6.5, "b"],
    [19, 43, 6.5, "b"],
    [41, 43, 6.5, "b"],
    [19, 59, 6.5, "b"],
    [41, 59, 6.5, "b"],
  ],
  9: [
    [14, 15, 6.5, "b"],
    [30, 15, 6.5, "b"],
    [46, 15, 6.5, "b"],
    [14, 37, 6.5, "r"],
    [30, 37, 6.5, "r"],
    [46, 37, 6.5, "r"],
    [14, 59, 6.5, "g"],
    [30, 59, 6.5, "g"],
    [46, 59, 6.5, "g"],
  ],
};
function stick(x, y, h, c, w = 6) {
  return `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${w / 2}" class="f-${c}"/><line x1="${x - w / 2}" x2="${x + w / 2}" y1="${y}" y2="${y}" class="node"/>`;
}
const BAMBOO = {
  2: [
    [30, 22, 24, "g"],
    [30, 54, 24, "b"],
  ],
  3: [
    [30, 21, 22, "b"],
    [19, 53, 22, "g"],
    [41, 53, 22, "g"],
  ],
  4: [
    [19, 22, 24, "g"],
    [41, 22, 24, "b"],
    [19, 54, 24, "b"],
    [41, 54, 24, "g"],
  ],
  5: [
    [17, 20, 22, "g"],
    [43, 20, 22, "b"],
    [30, 37, 22, "r"],
    [17, 56, 22, "b"],
    [43, 56, 22, "g"],
  ],
  6: [
    [16, 22, 24, "g"],
    [30, 22, 24, "g"],
    [44, 22, 24, "g"],
    [16, 54, 24, "b"],
    [30, 54, 24, "b"],
    [44, 54, 24, "b"],
  ],
  7: [
    [30, 13, 17, "r"],
    [16, 37, 18, "g"],
    [30, 37, 18, "g"],
    [44, 37, 18, "g"],
    [16, 61, 18, "b"],
    [30, 61, 18, "b"],
    [44, 61, 18, "b"],
  ],
  8: [
    [12, 22, 24, "g", 5.5],
    [24, 22, 24, "b", 5.5],
    [36, 22, 24, "b", 5.5],
    [48, 22, 24, "g", 5.5],
    [12, 54, 24, "g", 5.5],
    [24, 54, 24, "b", 5.5],
    [36, 54, 24, "b", 5.5],
    [48, 54, 24, "g", 5.5],
  ],
  9: [
    [16, 14, 17, "g"],
    [30, 14, 17, "r"],
    [44, 14, 17, "b"],
    [16, 37.5, 17, "g"],
    [30, 37.5, 17, "r"],
    [44, 37.5, 17, "b"],
    [16, 61, 17, "g"],
    [30, 61, 17, "r"],
    [44, 61, 17, "b"],
  ],
};
const txt = (x, y, s, cls, ch) =>
  `<text x="${x}" y="${y}" font-size="${s}" text-anchor="middle" dominant-baseline="central" class="${cls}">${ch}</text>`;
/** Small index label in a tile's top corner: numbers top-left, honor letters top-right. */
const cornerLeft = (label) => `<text x="5" y="15" font-size="14" class="lat f-k" opacity=".75">${label}</text>`;
const cornerRight = (label) =>
  `<text x="55" y="15" font-size="14" text-anchor="end" class="lat f-k" opacity=".75">${label}</text>`;
/** Shrink pip/stick art to 80% and nudge it down so it clears the corner label. */
const roomForCorner = (art) => `<g transform="translate(6 13.5) scale(.8)">${art}</g>`;

function faceArt(t) {
  if (t < 9) return txt(30, 23, 25, "cjk f-k", NUMS[t]) + txt(30, 52, 27, "cjk f-r", "萬") + cornerLeft(t + 1);
  if (t < 18) {
    const n = t - 8;
    if (n === 1) return pip(30, 37, 19, "b") + `<circle cx="30" cy="37" r="4" class="f-r"/>` + cornerLeft(1);
    return roomForCorner(DOTS[n].map(([x, y, r, c]) => pip(x, y, r, c)).join("")) + cornerLeft(n);
  }
  if (t < 27) {
    const n = t - 17;
    if (n === 1)
      return (
        // 1 Bamboo is traditionally a bird; here it's a little cat sitting on a stalk.
        `<rect x="26.5" y="50" width="7" height="20" rx="3.5" class="f-g"/><line x1="26.5" x2="33.5" y1="60" y2="60" class="node"/>` +
        `<path d="M15.5 33 L18 13 L29 24 Z M44.5 33 L42 13 L31 24 Z" class="f-g"/>` +
        `<circle cx="30" cy="35" r="15.5" class="f-g"/>` +
        `<circle cx="24" cy="33" r="2.4" class="f-w"/><circle cx="36" cy="33" r="2.4" class="f-w"/>` +
        `<path d="M27.6 39 h4.8 l-2.4 2.8z" class="f-r"/>` +
        cornerLeft(1)
      );
    return roomForCorner(BAMBOO[n].map(([x, y, h, c, w]) => stick(x, y, h, c, w)).join("")) + cornerLeft(n);
  }
  if (t < 31) return txt(30, 40, 36, "cjk f-k", WINDS[t - 27]) + cornerRight("ESWN"[t - 27]);
  // C for Chung (中, red dragon), F for Fa (發, green dragon).
  if (t === 31) return txt(30, 40, 36, "cjk f-r", "中") + cornerRight("C");
  if (t === 32) return txt(30, 40, 34, "cjk f-g", "發") + cornerRight("F");
  return `<rect x="12" y="11" width="36" height="52" rx="6" class="s-b" stroke-width="4"/><rect x="18" y="17" width="24" height="40" rx="3" class="s-b" stroke-width="1.6"/>`;
}

const BACK_ART =
  `<rect x="1" y="9" width="58" height="70" rx="8" class="edge-dark"/>` +
  `<rect x="1" y="1" width="58" height="72" rx="8" class="back"/>` +
  `<rect x="7" y="7" width="46" height="58" rx="6" class="back-in"/>` +
  `<g class="paw" transform="translate(0 -3)"><ellipse cx="30" cy="44" rx="9" ry="7.5"/><circle cx="19.5" cy="33" r="3.6"/><circle cx="26" cy="27.5" r="3.6"/><circle cx="34" cy="27.5" r="3.6"/><circle cx="40.5" cy="33" r="3.6"/></g>`;

/** Rotation in degrees → [viewBox, transform]. */
const ROTATIONS = {
  0: ["0 0 60 80", ""],
  90: ["0 0 80 60", "translate(80 0) rotate(90)"],
  180: ["0 0 60 80", "rotate(180 30 40)"],
  270: ["0 0 80 60", "translate(0 60) rotate(-90)"],
};

const svgCache = new Map();

/** The face art is drawn for a 73-unit-tall face; the thicker edge leaves 69. */
const FACE_SCALE = 69 / 73;

/**
 * @param {number} t tile type, or FACE_DOWN
 * @param {0 | 90 | 180 | 270} [rot]
 */
export function tileSVG(t, rot = 0) {
  const key = t + ":" + rot;
  if (svgCache.has(key)) return svgCache.get(key);
  const inner =
    t === FACE_DOWN
      ? BACK_ART
      : // A tile stands on the table: its face, then two bands of side edge below it (the lower one
        // in shadow), so it reads as a solid block rather than a flat picture.
        `<rect x="1" y="9" width="58" height="70" rx="8" class="edge-dark"/>` +
        `<rect x="1" y="5" width="58" height="70" rx="8" class="edge"/>` +
        `<rect x="1" y="1" width="58" height="69" rx="8" class="face"/>` +
        `<g transform="scale(1 ${FACE_SCALE})">${faceArt(t)}</g>`;
  const [vb, tr] = ROTATIONS[rot];
  const s = `<svg viewBox="${vb}" aria-hidden="true"><g transform="${tr}">${inner}</g></svg>`;
  svgCache.set(key, s);
  return s;
}

/** A small, non-interactive tile element. `extra` adds CSS classes. */
export function tileEl(t, rot = 0, extra = "") {
  const side = rot === 90 || rot === 270 ? " side" : "";
  const title = t < 0 ? "" : ` title="${tileName(t)}"`;
  return `<span class="t${side}${extra ? " " + extra : ""}"${title}>${tileSVG(t, rot)}</span>`;
}

/** A row of tiny tiles for inside buttons. */
export const miniTiles = (ts) => `<span class="mini">${ts.map((t) => tileEl(t)).join("")}</span>`;
