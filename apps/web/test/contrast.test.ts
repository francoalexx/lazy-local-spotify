import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// The accessibility tests cannot judge text over a gradient, so the glass is worked out here from the values in
// style.css. The worst case is the brightest point behind a surface: both pools stacked, and a ring across them.
// Blur averages what is behind it. It never makes the pools brighter, and of a ring, 2px in every 24, it leaves a
// twelfth. "Not drawn" is a browser that says it can blur and then does not: the rings are sharp there.

type Rgb = [number, number, number];
type Rgba = [...Rgb, number];

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

/** The custom properties in the first rule with this selector. */
function tokensOf(selector: string): Map<string, string> {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) throw new Error(`style.css has no rule ${selector}`);
  const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
  const pairs = body.matchAll(/(--[\w-]+):\s*([^;]+);/g);
  return new Map(Array.from(pairs, ([, name, value]) => [name as string, value as string]));
}

function parse(value: string): Rgba {
  const hex = /^#(..)(..)(..)$/.exec(value);
  if (hex) return [...hex.slice(1).map((part) => Number.parseInt(part, 16)), 1] as Rgba;
  const rgb = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/.exec(value);
  if (rgb) return rgb.slice(1).map(Number) as Rgba;
  throw new Error(`Not a colour this test can read: ${value}`);
}

const over = (below: Rgb, [r, g, b, a]: Rgba): Rgb => [
  r * a + below[0] * (1 - a),
  g * a + below[1] * (1 - a),
  b * a + below[2] * (1 - a),
];

/** The matrix that CSS uses for `saturate()`: https://drafts.fxtf.org/filter-effects/#feColorMatrixElement */
function saturate([r, g, b]: Rgb, s: number): Rgb {
  const grey = (1 - s) * (0.213 * r + 0.715 * g + 0.072 * b);
  return [r, g, b].map((part) => Math.min(255, Math.max(0, grey + s * part))) as Rgb;
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((part) => {
    const share = part / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: Rgb, other: Rgb): number {
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b) as [
    number,
    number,
  ];
  return (light + 0.05) / (dark + 0.05);
}

const TEXT = 4.5;
const SHAPE = 3; // the focus ring, the progress bar, icon circles, the edge of the notice

const root = tokensOf(':root');
const SATURATION = Number(/backdrop-filter: blur\(30px\) saturate\(([\d.]+)\)/.exec(css)?.[1]);

for (const hue of ['violet', 'orange', 'teal']) {
  for (const look of ['glass', 'not drawn', 'solid'] as const) {
    test(`contrast, ${hue}, ${look}`, () => {
      const tokens = new Map([...root, ...tokensOf(`[data-hue="${hue}"]`)]);
      const token = (name: string): string => {
        const value = tokens.get(`--${name}`);
        if (value === undefined) throw new Error(`style.css has no --${name}`);
        return value;
      };
      const color = (name: string) => parse(token(name));
      const solid = (name: string) => color(name).slice(0, 3) as Rgb;

      // Solid surfaces lie over the pools too, in a browser without blur.
      const [r, g, b] = color('blob');
      const pool: Rgba = [r, g, b, Number.parseFloat(token('pool')) / 100];
      const light = over(over(solid('base'), pool), pool);
      const bare = over(light, color('ring'));
      const [red, green, blue, alpha] = color('ring');
      const blurred = saturate(over(light, [red, green, blue, alpha / 12]), SATURATION);
      const glass = {
        glass: over(blurred, color('glass')),
        'not drawn': over(bare, color('glass')),
        solid: solid('solid-glass'),
      }[look];
      const sheet = look === 'solid' ? solid('solid-sheet') : over(bare, color('sheet'));

      const pairs: [text: string, on: string, behind: Rgb, least: number][] = [
        ['ink', 'the background', bare, TEXT],
        ['accent', 'the background', bare, SHAPE],
        ['ink', 'glass', glass, TEXT],
        ['ink-muted', 'glass', glass, TEXT],
        ['ink-faint', 'glass', glass, TEXT],
        ['accent', 'glass', glass, TEXT],
        ['warn', 'glass', glass, SHAPE],
        ['accent', 'the empty progress bar', over(glass, color('track')), SHAPE],
        ['ink', 'a button on glass', over(glass, color('wash')), TEXT],
        ['ink-muted', 'a disabled button', over(glass, color('wash')), TEXT],
        ['ink', 'a sheet', sheet, TEXT],
        ['ink-muted', 'a sheet', sheet, TEXT],
        ['ink-faint', 'a sheet', sheet, TEXT],
        ['accent', 'a sheet', sheet, SHAPE],
        ['ink', 'a button on a sheet', over(sheet, color('wash')), TEXT],
        ['on-accent', 'the accent', solid('accent'), TEXT],
      ];
      for (const [text, on, behind, least] of pairs) {
        const ratio = contrast(solid(text), behind);
        if (process.env.SHOW) console.log(hue, look, text, on, ratio.toFixed(2));
        expect.soft(ratio, `--${text} on ${on}`).toBeGreaterThanOrEqual(least);
      }
    });
  }
}
