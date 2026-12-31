// Зарлагын ангиллын өнгө: хүйтнээс дулаан руу (хөх → улаан), түлхүүрээр тогтвортой.
// Бэх (ink) нь текст ба багана, угаалга (wash) нь товчны дэвсгэр.
// Хос бүр WCAG AA: энгийн текст 4.5:1, график 3:1 — гэрэл, харанхуй, нүдэнд ээлтэй.

export const CATEGORY_KEYS = ['food', 'housing', 'transport', 'health', 'kids', 'comm', 'other'];

/** Текст суух боломжтой дэвсгэр (хуудас, карт, улирлын тэнгэр) ба баганын зам. */
export const THEME_SURFACES = {
  light: {
    text: '#0e1a36',
    track: '#e6edf9',
    backgrounds: ['#f4f7fd', '#e6edf9', '#edf2fb', '#ffffff', '#f2f6fd', '#d6e3f5', '#f2f6fc', '#c9d3e2', '#eef2f8', '#ffe8b8', '#f4f7fd', '#fde1c4', '#f6f2ec'],
  },
  dark: {
    text: '#e8eefc',
    track: '#16254d',
    backgrounds: ['#070e24', '#101c3d', '#16254d', '#060d22', '#0d1937', '#13234a', '#1b2d58', '#0d2147', '#1a2540', '#070d1f', '#2a1d0c', '#2a160c'],
  },
  comfort: {
    text: '#3a2e1f',
    track: '#e7dabf',
    backgrounds: ['#f1e8d5', '#fbf5e8', '#e7dabf', '#eee4cf', '#f9f2e2', '#f1e7d0', '#e5d8bb', '#e8e2d6', '#d9cfbd', '#f6deae', '#efcfa4'],
  },
};

export const CATEGORY_PALETTE = {
  light: {
    food:      { ink: '#285e8a', wash: '#dbe9fb' },
    housing:   { ink: '#216273', wash: '#d9efec' },
    transport: { ink: '#1a6657', wash: '#dcf0e3' },
    health:    { ink: '#1e6740', wash: '#e6e4fb' },
    kids:      { ink: '#72561d', wash: '#fbecd0' },
    comm:      { ink: '#8b4923', wash: '#fbe3d9' },
    other:     { ink: '#9e392e', wash: '#f8dfe6' },
  },
  dark: {
    food:      { ink: '#8ec7f6', wash: '#1b3763' },
    housing:   { ink: '#80ddef', wash: '#173c48' },
    transport: { ink: '#83e2cf', wash: '#173d3a' },
    health:    { ink: '#88ddad', wash: '#2b2f66' },
    kids:      { ink: '#f7ce6e', wash: '#3f3527' },
    comm:      { ink: '#f6a16f', wash: '#43293a' },
    other:     { ink: '#f39186', wash: '#40264a' },
  },
  comfort: {
    food:      { ink: '#1e5c8f', wash: '#dcdccb' },
    housing:   { ink: '#1d6172', wash: '#d8dfc7' },
    transport: { ink: '#1d6355', wash: '#dadfbf' },
    health:    { ink: '#1a663d', wash: '#e0d6cc' },
    kids:      { ink: '#6f5420', wash: '#eed9ae' },
    comm:      { ink: '#864a27', wash: '#efd2b8' },
    other:     { ink: '#9f3428', wash: '#ecd0c2' },
  },
};

const hexToRgb = (hex) => {
  const n = parseInt(String(hex).replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const channel = (c) => {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};

/** WCAG 2 харьцангуй гэрэлтэлт. */
export function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG 2 contrast ratio, 1 (ижил) … 21 (хар/цагаан). */
export function contrastRatio(a, b) {
  const L1 = relativeLuminance(a);
  const L2 = relativeLuminance(b);
  const [hi, lo] = L1 > L2 ? [L1, L2] : [L2, L1];
  return (hi + 0.05) / (lo + 0.05);
}

/** Ангиллын өнгө. Үл таних түлхүүр → «Бусад», үл таних сэдэв → гэрэл. */
export function categoryColor(key, theme = 'light') {
  const pal = CATEGORY_PALETTE[theme] || CATEGORY_PALETTE.light;
  if (pal[key]) return pal[key];
  // Өрхийн нэмсэн төрөл: түлхүүрээрээ тогтвортой, шалгасан хосуудаас нэгийг авна
  if (/^c_/.test(key)) return pal[CATEGORY_KEYS[[...key].reduce((n, c) => n + c.charCodeAt(0), 0) % CATEGORY_KEYS.length]];
  return pal.other;
}

/** style="" дээр тавих CSS хувьсагч. */
export function categoryStyle(key, theme = 'light') {
  const { ink, wash } = categoryColor(key, theme);
  return `--cat:${ink};--cat-fg:${ink};--cat-bg:${wash}`;
}
