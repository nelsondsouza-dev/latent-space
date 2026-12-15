import { expect, test } from 'bun:test';
import { Search, WordIndex } from '../src/search';

test('exact lookup keeps the last case variant, fuzzy search keeps the first shortest match', () => {
  const words = new WordIndex(['rainbow', 'brain', 'rainy', 'RAIN', 'Rain']);
  expect(words.lookup('rain')).toBe(4);
  expect(words.find('rain')).toBe(4);
  expect(words.find('rai')).toBe(3);
  expect(words.find('ain')).toBe(3);
  expect(words.find('ai')).toBe(-1);
});

test('a whole word arrives immediately, while typing and composition can continue through a match', () => {
  const words = ['rain', 'rainbow'];
  let missed = false;
  const input = Object.assign(new EventTarget(), {
    value: '',
    classList: {
      toggle(_: string, on: boolean) {
        missed = on;
      },
    },
  });
  const hits: number[] = [];
  const change = (value: string, data: string, isComposing = false, type = 'input') => {
    input.value = value;
    input.dispatchEvent(Object.assign(new Event(type), { data, isComposing }));
  };
  const delays: number[] = [];
  let run = () => {};
  Object.assign(globalThis, {
    window: {
      setTimeout(fn: () => void, delay: number) {
        run = fn;
        delays.push(delay);
        return 0;
      },
    },
  });
  try {
    new Search(input as HTMLInputElement, new WordIndex(words), words, {
      focused: () => hits.at(-1) ?? -1,
      focus: (i) => hits.push(i),
      clear: () => hits.push(-1),
    });
    change('rai', 'rai');
    change('rain', 'n');
    change('rainbow', 'w');
    expect(delays).toEqual([220, 140, 140]);
    run();
    change(' RAIN ', ' RAIN ');
    expect(delays.at(-1)).toBe(0);
    run();
    change('rainbow', 'rainbow', true);
    expect(delays).toHaveLength(4);
    change('rainbow', 'rainbow', false, 'compositionend');
    expect(delays).toHaveLength(5);
    run();
    change('rainbow', 'rainbow');
    run();
    expect(hits).toEqual([1, 0, 1]);
    change('', '');
    run();
    expect(hits).toEqual([1, 0, 1, -1]);
    change('zzz', 'zzz');
    run();
    expect(missed).toBe(true);
    change('r', 'r');
    expect(missed).toBe(false);
  } finally {
    Reflect.deleteProperty(globalThis, 'window');
  }
});
