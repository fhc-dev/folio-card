import React from 'react';
import highlightsData from '../data/highlights.json';
import { buildRoughHighlightPaths } from '../lib/roughStroke';
import { tokenizeForHighlight } from '../lib/typography';
import type { HighlightColor, HighlightColorId, WordHighlightMap } from '../types/folio';

const HIGHLIGHT_MAP = new Map<HighlightColorId, HighlightColor>(
  (highlightsData as HighlightColor[]).map((h) => [h.id, h])
);

interface HighlightedTextProps {
  text: string;
  blockId: string;
  scopeKey: string;
  highlights: WordHighlightMap;
  isDarkSurface: boolean;
  onToggleWord: (wordKey: string) => void;
  /** Optional subtle visual offset seed so different blocks vary organically. */
  seedOffset?: number;
  preventOrphans?: boolean;
  interactive?: boolean;
}

function hashKey(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Renders verbatim words with click-to-toggle hand-drawn brush/marker SVG highlights
 * embedded directly behind each span so they stay pixel-accurate during scaling and 2x PNG export.
 */
export const HighlightedText: React.FC<HighlightedTextProps> = ({
  text,
  blockId,
  scopeKey,
  highlights,
  isDarkSurface,
  onToggleWord,
  seedOffset = 0,
  preventOrphans = true,
  interactive = true,
}) => {
  const tokens = tokenizeForHighlight(text, preventOrphans);

  const renderToken = (tokenIndex: number) => {
    const token = tokens[tokenIndex];
    const wordKey = `${blockId}::${scopeKey}::${token.index}`;
    const prevKey = tokenIndex > 0 ? `${blockId}::${scopeKey}::${tokens[tokenIndex - 1].index}` : '';
    const nextKey =
      tokenIndex < tokens.length - 1
        ? `${blockId}::${scopeKey}::${tokens[tokenIndex + 1].index}`
        : '';

    const activeColorId = highlights[wordKey];
    const color = activeColorId ? HIGHLIGHT_MAP.get(activeColorId) : undefined;
    const prevSame = Boolean(activeColorId && highlights[prevKey] === activeColorId);
    const nextSame = Boolean(activeColorId && highlights[nextKey] === activeColorId);

    const paths = color
      ? buildRoughHighlightPaths(
          hashKey(wordKey) + seedOffset,
          prevSame ? 'flat' : 'round',
          nextSame ? 'flat' : 'round'
        )
      : null;

    const fillOpacity = color ? (isDarkSurface ? color.darkOpacity : color.lightOpacity) : 0;
    const hasTrailingPunct = !nextSame && /[.,;:!?"”'’)\]]+$/.test(token.word);

    // Optional polish: render inline markdown strikethrough (~~~weird~~~) cleanly without literal tildes
    const strikeMatch = token.word.match(/^([“"‘'(]*)~~~([^~]+)~~~([”"’'.,;:!?\])]*)$/);
    const renderedWord = strikeMatch ? (
      <>
        {strikeMatch[1]}
        <del style={{ textDecorationThickness: '0.07em', textDecorationColor: 'currentColor' }}>
          {strikeMatch[2]}
        </del>
        {strikeMatch[3]}
      </>
    ) : (
      token.word
    );

    const svgLeft = prevSame ? '-0.04em' : '-0.08em';
    const svgRight = nextSame ? '-0.04em' : hasTrailingPunct ? '-0.20em' : '-0.09em';
    const svgWidth =
      prevSame && nextSame
        ? 'calc(100% + 0.08em)'
        : prevSame
          ? hasTrailingPunct
            ? 'calc(100% + 0.24em)'
            : 'calc(100% + 0.13em)'
          : nextSame
            ? 'calc(100% + 0.12em)'
            : hasTrailingPunct
              ? 'calc(100% + 0.28em)'
              : 'calc(100% + 0.17em)';

    const keepHyphenTogether =
      token.word.length <= 28 &&
      !/[/:]/.test(token.word) &&
      /[\p{L}\p{N}]-[\p{L}\p{N}]/u.test(token.word);

    return (
      <span
        key={wordKey}
        role={interactive ? 'button' : undefined}
        tabIndex={interactive ? 0 : undefined}
        aria-pressed={interactive && Boolean(activeColorId) ? true : undefined}
        title={interactive ? (activeColorId ? 'Click to update or remove highlight' : 'Click to highlight word') : undefined}
        onClick={
          interactive
            ? (e) => {
                e.stopPropagation();
                onToggleWord(wordKey);
              }
            : undefined
        }
        onKeyDown={
          interactive
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onToggleWord(wordKey);
                }
              }
            : undefined
        }
        className={interactive ? 'card-word-token cursor-pointer' : undefined}
        style={{
          position: 'relative',
          display: 'inline',
          whiteSpace: keepHyphenTogether ? 'nowrap' : undefined,
          paddingLeft: prevSame ? '0.07em' : '0.03em',
          paddingRight: nextSame ? '0.07em' : hasTrailingPunct ? '0.08em' : '0.03em',
          marginLeft: prevSame ? '-0.07em' : '-0.03em',
          marginRight: nextSame ? '-0.07em' : hasTrailingPunct ? '-0.08em' : '-0.03em',
          WebkitBoxDecorationBreak: 'clone',
          boxDecorationBreak: 'clone',
          outline: 'none',
        }}
      >
        {paths && color && (
          <svg
            aria-hidden="true"
            viewBox="0 0 100 40"
            preserveAspectRatio="none"
            style={{
              position: 'absolute',
              left: svgLeft,
              right: svgRight,
              top: '0.02em',
              bottom: '0.02em',
              width: svgWidth,
              height: 'calc(100% - 0.04em)',
              pointerEvents: 'none',
              zIndex: 0,
              overflow: 'visible',
            }}
          >
            <path d={paths.primary} fill={color.hex} fillOpacity={fillOpacity} />
            <path
              d={paths.secondary}
              fill={color.hex}
              fillOpacity={Math.min(0.75, fillOpacity * 0.65)}
            />
          </svg>
        )}
        <span style={{ position: 'relative', zIndex: 1 }}>{renderedWord}</span>
      </span>
    );
  };

  // Assemble word nodes, binding penultimate + final short word in a nowrap group for orphan prevention
  const nodes: React.ReactNode[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.bindNext && i + 1 < tokens.length) {
      nodes.push(
        <span key={`pair-${i}`} style={{ whiteSpace: 'nowrap' }}>
          {renderToken(i)}
          {'\u00A0'}
          {renderToken(i + 1)}
        </span>
      );
      i += 1;
    } else {
      nodes.push(
        <React.Fragment key={`frag-${i}`}>
          {renderToken(i)}
          {i < tokens.length - 1 ? ' ' : null}
        </React.Fragment>
      );
    }
  }

  return <>{nodes}</>;
};
