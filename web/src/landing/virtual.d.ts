declare module 'virtual:drift' {
  /** A word that means something else in the second model. Computed at build time by scripts/drift.ts. */
  export interface DriftPair {
    /** The word, and the two models. */
    w: number;
    a: number;
    b: number;
    say: string;
    /** The first five neighbours of the word in each model. */
    na: number[];
    nb: number[];
    /** How many words have completely different neighbours in the two models. */
    n: number;
    /** Those words, as the gaps between their numbers. */
    ids: number[];
  }
  const pairs: DriftPair[];
  export default pairs;
}
