/**
 * Deterministic seeded PRNG (Mulberry32) so hand-drawn highlighter strokes
 * look genuinely organic yet stay perfectly stable across re-renders and PNG export.
 */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface RoughHighlightPaths {
  /** Primary broad marker wash path (0..100 coordinate box). */
  primary: string;
  /** Subtle second translucent pass mimicking natural felt-tip overlap. */
  secondary: string;
}

/**
 * Generates organic rough-notation-style hand-drawn brush stroke SVG paths
 * in a normalized 0..100 × 0..40 viewBox so they stretch crisply behind any word width.
 */
export function buildRoughHighlightPaths(
  seedInput: number,
  edgeLeft: 'round' | 'flat',
  edgeRight: 'round' | 'flat'
): RoughHighlightPaths {
  const rand = seededRandom(seedInput * 2654435761 + 17);

  const jitter = (amp: number) => (rand() - 0.5) * 2 * amp;

  const leftPad = edgeLeft === 'round' ? 0.8 : 0;
  const rightPad = edgeRight === 'round' ? 99.6 : 100;

  // Primary stroke polygon with gentle hand-drawn wave along top and bottom
  const topY1 = 6.5 + jitter(2.2);
  const topY2 = 4.5 + jitter(2.0);
  const topY3 = 6.2 + jitter(2.1);

  const botY1 = 35.5 + jitter(2.0);
  const botY2 = 36.8 + jitter(1.8);
  const botY3 = 34.8 + jitter(2.2);

  const leftSkew = edgeLeft === 'round' ? jitter(1.2) : 0;
  const rightSkew = edgeRight === 'round' ? jitter(1.4) : 0;

  const primary = [
    `M ${leftPad + leftSkew} ${topY1.toFixed(1)}`,
    `C 32 ${topY2.toFixed(1)}, 68 ${(topY2 + jitter(1.6)).toFixed(1)}, ${rightPad + rightSkew} ${topY3.toFixed(1)}`,
    edgeRight === 'round'
      ? `C ${(rightPad + 1.4).toFixed(1)} 16, ${(rightPad + 0.8).toFixed(1)} 27, ${rightPad - rightSkew * 0.6} ${botY3.toFixed(1)}`
      : `L ${rightPad} ${botY3.toFixed(1)}`,
    `C 66 ${botY2.toFixed(1)}, 34 ${(botY2 + jitter(1.5)).toFixed(1)}, ${leftPad - leftSkew * 0.5} ${botY1.toFixed(1)}`,
    edgeLeft === 'round'
      ? `C ${(leftPad - 1.2).toFixed(1)} 25, ${(leftPad - 1.0).toFixed(1)} 15, ${leftPad + leftSkew} ${topY1.toFixed(1)}`
      : `L ${leftPad} ${topY1.toFixed(1)}`,
    'Z',
  ].join(' ');

  // Secondary slight offset wash for real highlighter texture
  const sTop = 9 + jitter(2.4);
  const sBot = 33.5 + jitter(2.2);
  const secondary = [
    `M ${(leftPad + 1).toFixed(1)} ${sTop.toFixed(1)}`,
    `Q 50 ${(sTop - 2 + jitter(2)).toFixed(1)}, ${(rightPad - 0.5).toFixed(1)} ${(sTop + jitter(2)).toFixed(1)}`,
    `L ${(rightPad - 1).toFixed(1)} ${sBot.toFixed(1)}`,
    `Q 50 ${(sBot + 1.8 + jitter(2)).toFixed(1)}, ${(leftPad + 0.5).toFixed(1)} ${(sBot + jitter(2)).toFixed(1)}`,
    'Z',
  ].join(' ');

  return { primary, secondary };
}
