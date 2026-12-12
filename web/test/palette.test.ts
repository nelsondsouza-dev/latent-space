import { describe, expect, test } from 'bun:test';
import { categoryColors } from '../src/palette';

const NAMES = ['noun.plant', 'noun.animal', 'noun.food', 'noun.person', 'verb.motion', 'verb.body', 'adj.all', 'adv.all'];

describe('categoryColors', () => {
  test('gives every category one colour, in input order, as linear sRGB in [0, 1] and an oklch string', () => {
    const colors = categoryColors(NAMES);
    expect(colors).toHaveLength(NAMES.length);
    for (const c of colors) {
      expect(c.linear).toHaveLength(3);
      for (const v of c.linear) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      expect(c.css).toMatch(/^oklch\(0\.\d+ 0\.\d+ \d+\)$/);
    }
  });

  test('a category keeps its colour whatever order the names come in', () => {
    const forward = categoryColors(NAMES);
    const backward = categoryColors([...NAMES].reverse());
    NAMES.forEach((_, i) => {
      expect(backward[NAMES.length - 1 - i]).toEqual(forward[i]);
    });
  });

  test('hue runs along the part of speech: first and last noun sit at the ends of its range', () => {
    const [first, , , last] = categoryColors(['noun.plant', 'noun.animal', 'noun.food', 'noun.Tops']);
    expect(first.css).toContain(' 150)');
    expect(last.css).toContain(' 320)');
  });

  test('categories of one part of speech each get their own colour', () => {
    const nouns = NAMES.filter((n) => n.startsWith('noun.'));
    expect(new Set(categoryColors(nouns).map((c) => c.css)).size).toBe(nouns.length);
  });

  test('neighbouring categories differ in lightness as well as hue', () => {
    const lightness = categoryColors(['noun.plant', 'noun.animal', 'noun.food', 'noun.body']).map((c) => Number(c.css.slice(6).split(' ')[0]));
    lightness.slice(1).forEach((l, i) => {
      expect(l).not.toBe(lightness[i]);
    });
  });

  test('a name the ordering does not know still gets a colour, and a lone category takes the start of its range', () => {
    const [known, unknown] = categoryColors(['noun.plant', 'noun.unlisted']);
    expect(known.css).toMatch(/^oklch/);
    expect(unknown.css).toMatch(/^oklch/);
    expect(unknown.css).not.toBe(known.css);
    const [only] = categoryColors(['verb.body']);
    expect(only.css).toContain(' 20)');
  });

  test('returns nothing for no categories', () => {
    expect(categoryColors([])).toEqual([]);
  });
});
