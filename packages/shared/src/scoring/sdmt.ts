import { type Rng, pickOne, shuffle } from '../random.js';
import { SDMT_CONFIG } from '../test-config.js';
import { formatMmSs } from '../time.js';

export interface SymbolNumberPair {
  symbol: string;
  number: number;
}

export interface SdmtAnswer {
  /** Digit entered (1–9). */
  value: number;
  /** Milliseconds from the start of the test to the (last) entry of this cell. */
  elapsedMs: number;
}

export interface SdmtRawData {
  /** Key shown at the top: one symbol per digit 1–9, shuffled for each test. */
  symbolNumberMap: readonly SymbolNumberPair[];
  /** Symbol of each item, in grid order. */
  items: readonly string[];
  /** Answers in grid order; cells can only be filled in order, so answers[i] belongs to items[i]. */
  answers: readonly SdmtAnswer[];
}

export interface SymbolMistake {
  symbol: string;
  expected: number;
  entered: number;
  /** Symbol that the key pairs with the entered digit. */
  confusedWith: string;
}

export interface SdmtScore {
  total_result: number;
  total_mistakes: number;
  times: string[];
  result_increment: number[];
  symbol_mistakes: SymbolMistake[];
}

/** Pairs the symbols, in random order, with digits 1–9. */
export function generateSdmtKey(rng: Rng, symbols: readonly string[]): SymbolNumberPair[] {
  if (symbols.length !== SDMT_CONFIG.symbolsInKey || new Set(symbols).size !== symbols.length) {
    throw new RangeError(`SDMT needs ${SDMT_CONFIG.symbolsInKey} distinct symbols`);
  }
  return shuffle(rng, symbols).map((symbol, i) => ({ symbol, number: i + 1 }));
}

/** Random symbol per cell; the same symbol never appears twice in a row (D-025). */
export function generateSdmtItems(rng: Rng, symbols: readonly string[], count: number): string[] {
  if (symbols.length < 2) {
    throw new RangeError('SDMT needs at least two symbols');
  }
  const items: string[] = [];
  for (let i = 0; i < count; i++) {
    const previous = items[i - 1];
    const pool = symbols.filter((symbol) => symbol !== previous);
    items.push(pickOne(rng, pool));
  }
  return items;
}

export function scoreSdmt(data: SdmtRawData): SdmtScore {
  const numberBySymbol = new Map(data.symbolNumberMap.map((pair) => [pair.symbol, pair.number]));
  const symbolByNumber = new Map(data.symbolNumberMap.map((pair) => [pair.number, pair.symbol]));
  if (data.answers.length > data.items.length) {
    throw new RangeError('SDMT has more answers than items');
  }

  const times: string[] = [];
  const resultIncrement: number[] = [];
  const symbolMistakes: SymbolMistake[] = [];
  let correct = 0;

  data.answers.forEach((answer, i) => {
    const symbol = data.items[i];
    const expected = symbol === undefined ? undefined : numberBySymbol.get(symbol);
    if (symbol === undefined || expected === undefined) {
      throw new RangeError(`SDMT item ${i + 1} uses a symbol that is not in the key`);
    }
    if (answer.value === expected) {
      correct++;
    } else {
      symbolMistakes.push({
        symbol,
        expected,
        entered: answer.value,
        confusedWith: symbolByNumber.get(answer.value) ?? '',
      });
    }
    times.push(formatMmSs(answer.elapsedMs / 1000));
    resultIncrement.push(correct);
  });

  return {
    total_result: correct,
    total_mistakes: symbolMistakes.length,
    times,
    result_increment: resultIncrement,
    symbol_mistakes: symbolMistakes,
  };
}

export interface SymbolMistakeSummary {
  symbol: string;
  /** Times this symbol was answered wrongly. */
  count: number;
  /** Symbols it was confused with, most frequent first. */
  confusions: { symbol: string; count: number }[];
}

/**
 * Aggregates mistakes (of one test or of all tests) per symbol, for the professional's error
 * summary. Sorted by number of mistakes, most frequent first.
 */
export function summarizeSymbolMistakes(
  mistakes: readonly SymbolMistake[],
): SymbolMistakeSummary[] {
  const bySymbol = new Map<string, Map<string, number>>();
  for (const mistake of mistakes) {
    const confusions = bySymbol.get(mistake.symbol) ?? new Map<string, number>();
    confusions.set(mistake.confusedWith, (confusions.get(mistake.confusedWith) ?? 0) + 1);
    bySymbol.set(mistake.symbol, confusions);
  }
  return [...bySymbol.entries()]
    .map(([symbol, confusions]) => ({
      symbol,
      count: [...confusions.values()].reduce((a, b) => a + b, 0),
      confusions: [...confusions.entries()]
        .map(([confused, count]) => ({ symbol: confused, count }))
        .sort((a, b) => b.count - a.count || a.symbol.localeCompare(b.symbol)),
    }))
    .sort((a, b) => b.count - a.count || a.symbol.localeCompare(b.symbol));
}
