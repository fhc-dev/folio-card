import React, { forwardRef, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { resolveAttribution } from '../lib/attribution';
import { toCorsSafeImageUrl } from '../lib/exportPng';
import {
  computeListFontSize,
  computeQuoteFontSize,
  derivePhotoPalette,
  formatEditorialDate,
  getAutoFitBounds,
  getDisplayLineHeight,
  stripLeadingQuoteMark,
} from '../lib/typography';
import {
  RATIO_SPECS,
  type AspectRatio,
  type CardPreset,
  type EssayBlock,
  type ImportedEssay,
  type WordHighlightMap,
} from '../types/folio';
import { HighlightedText } from './HighlightedText';

interface CardCanvasProps {
  essay: ImportedEssay;
  /** Primary selected block. */
  block: EssayBlock;
  /** Optional joined consecutive blocks (includes `block` when joining 2–3 blocks). */
  joinedBlocks?: EssayBlock[];
  preset: CardPreset;
  ratio: AspectRatio;
  highlights: WordHighlightMap;
  customPhotoUrl?: string | null;
  showTitle: boolean;
  showAuthor: boolean;
  showDate: boolean;
  useSourceAccent: boolean;
  onToggleWord: (wordKey: string) => void;
  /** Called when text still exceeds the slot at minimum auto-fit font size. */
  onOverflowChange?: (overflowing: boolean) => void;
  /** CSS display scale calculated by the studio stage container. */
  scale?: number;
  /** If true, hides interactive affordances (used for clean export cloning). */
  exportMode?: boolean;
}

/**
 * Inline SVG fractal noise overlay (3%–4.8% opacity) so paper grain survives
 * identically inside both live preview and quantized 2x PNG rasterization.
 */
const GrainOverlay: React.FC<{ opacity: number; idSuffix: string; dark?: boolean }> = ({
  opacity,
  idSuffix,
  dark = false,
}) => {
  const filterId = `folio-grain-${idSuffix}`;
  return (
    <svg
      aria-hidden="true"
      width="100%"
      height="100%"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        opacity,
        mixBlendMode: dark ? 'screen' : 'multiply',
        zIndex: 20,
      }}
    >
      <filter id={filterId}>
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.78"
          numOctaves="3"
          stitchTiles="stitch"
        />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <rect width="100%" height="100%" filter={`url(#${filterId})`} />
    </svg>
  );
};

export const CardCanvas = forwardRef<HTMLDivElement, CardCanvasProps>(
  (
    {
      essay,
      block,
      joinedBlocks,
      preset,
      ratio,
      highlights,
      customPhotoUrl,
      showTitle,
      showAuthor,
      showDate,
      useSourceAccent,
      onToggleWord,
      onOverflowChange,
      scale = 1,
      exportMode = false,
    },
    ref
  ) => {
    const spec = RATIO_SPECS[ratio];
    const isWide = ratio === '16:9' || ratio === '1.91:1';
    const isLinkPreview = ratio === '1.91:1';
    const isTall = ratio === '4:5' || ratio === '9:16';
    const isStory = ratio === '9:16';
    const isDark = preset.surface === 'dark' || preset.surface === 'photo';
    const formattedDate = showDate ? formatEditorialDate(essay.publishedAt) : null;

    const effectiveAccent =
      useSourceAccent && essay.accentColor && preset.surface !== 'photo'
        ? essay.accentColor
        : preset.accentColor;

    const photoPalette = derivePhotoPalette(essay.coverImagePalette, essay.accentColor);
    const rawPhoto = customPhotoUrl ?? essay.coverImage;
    const safePhotoSrc = toCorsSafeImageUrl(rawPhoto);

    // Resolve verbatim passage segments (supports joining 2–3 consecutive blocks)
    const activeBlocks = useMemo(() => {
      if (joinedBlocks && joinedBlocks.length > 0) return joinedBlocks;
      return [block];
    }, [block, joinedBlocks]);

    const isList = activeBlocks.length === 1 && activeBlocks[0].type === 'list';
    const isCode = activeBlocks.length === 1 && activeBlocks[0].type === 'code';

    const listItems = useMemo(() => {
      if (!isList) return [];
      const b = activeBlocks[0];
      return b.items && b.items.length > 0
        ? b.items
        : b.text
            .split(/\n+/)
            .map((s) => s.trim())
            .filter(Boolean);
    }, [activeBlocks, isList]);

    const segments = useMemo(() => {
      return activeBlocks.map((b, idx) => {
        if (idx === 0) {
          const { quoteChar, body } = stripLeadingQuoteMark(b.text);
          return {
            blockId: b.id,
            type: b.type,
            body,
            quoteChar: b.type === 'quote' ? (quoteChar ?? '“') : quoteChar,
          };
        }
        return {
          blockId: b.id,
          type: b.type,
          body: b.text.trim(),
          quoteChar: null,
        };
      });
    }, [activeBlocks]);

    const totalTextLen = useMemo(
      () =>
        isList
          ? listItems.join(' ').length
          : isCode
            ? (activeBlocks[0].code ?? activeBlocks[0].text).length
            : segments.reduce((sum, s) => sum + s.body.length, 0),
      [activeBlocks, isCode, isList, listItems, segments]
    );

    const leadSegment = segments[0];
    const displayQuoteChar = !isList && !isCode ? leadSegment?.quoteChar : null;

    // Guaranteed source attribution: author + publication/domain, falling back to domain when author is blank
    const attribution = useMemo(() => resolveAttribution(essay), [essay]);
    const authorLine = attribution.primaryLine;
    const handleLine = attribution.secondaryLine;
    // Avoid showing the same domain string twice when both author and publication are empty
    const publicationLabel =
      attribution.sourceLabel &&
      (attribution.author || attribution.publication || attribution.sourceLabel !== attribution.primaryLine)
        ? attribution.sourceLabel
        : '';
    const showHeading = showTitle && Boolean(essay.title?.trim());
    const showAuthorLine = showAuthor && Boolean(authorLine);
    const titleFontSize = (base: number) => {
      const len = essay.title?.length ?? 0;
      if (len > 82) return Math.max(12, base - 2.5);
      if (len > 54) return Math.max(12.5, base - 1.5);
      return base;
    };

    // Canonical paddings tuned to give the hero text maximum presence without edge crowding
    const padX = isWide ? 72 : isStory ? 84 : isTall ? 78 : 76;
    const padY = isLinkPreview ? 40 : isWide ? 50 : isStory ? 112 : isTall ? 72 : 64;

    const presetKind =
      preset.id === 'book-excerpt'
        ? 'book'
        : preset.id === 'dark-tech-minimal'
          ? 'dark'
          : preset.id === 'photo-palette'
            ? 'photo'
            : preset.id === 'list-framework'
              ? 'list'
              : 'paper';

    const leadingKind =
      isList
        ? 'list'
        : presetKind === 'dark' || presetKind === 'list'
          ? 'sans'
          : presetKind === 'book'
            ? 'book'
            : 'serif';

    const fallbackSize = isList
      ? computeListFontSize(listItems.length, totalTextLen, ratio)
      : isCode
        ? 26
        : computeQuoteFontSize(
            totalTextLen,
            ratio,
            presetKind === 'photo' ? 'photo' : leadingKind === 'sans' ? 'sans' : 'serif'
          );

    const bodySlotRef = useRef<HTMLDivElement | null>(null);
    const measureContentRef = useRef<HTMLDivElement | null>(null);
    const [fittedSize, setFittedSize] = useState<number>(fallbackSize);
    const [isOverflowing, setIsOverflowing] = useState<boolean>(false);
    const [fontEpoch, setFontEpoch] = useState(0);

    // Re-run auto-fit once self-hosted fonts finish loading so metrics are exact
    React.useEffect(() => {
      let alive = true;
      if ('fonts' in document && document.fonts?.ready) {
        document.fonts.ready.then(() => {
          if (alive) setFontEpoch((e) => e + 1);
        });
      }
      return () => {
        alive = false;
      };
    }, []);

    // DOM-measured auto-fit: start large and step down until content fills the slot cleanly
    const contentSignature = useMemo(
      () =>
        `${preset.id}|${ratio}|${showHeading ? essay.title : ''}|${showAuthorLine ? authorLine : ''}|${publicationLabel}|${showDate}|${isList ? listItems.join('~') : isCode ? activeBlocks[0].text : segments.map((s) => `${s.blockId}:${s.body}`).join('||')}|${fontEpoch}`,
      [activeBlocks, authorLine, essay.title, fontEpoch, isCode, isList, listItems, preset.id, publicationLabel, ratio, segments, showAuthorLine, showDate, showHeading]
    );

    useLayoutEffect(() => {
      const slot = bodySlotRef.current;
      const content = measureContentRef.current;
      if (!slot || !content) return;

      const availableH = slot.clientHeight;
      const availableW = slot.clientWidth;
      if (availableH <= 0 || availableW <= 0) return;

      const { max, min, step } = isCode
        ? { max: 32, min: 14, step: 1 }
        : getAutoFitBounds(ratio, presetKind, isList);
      // Target comfortable breathing room so descenders/highlights never clip
      const targetMaxH = availableH * 0.94;

      let chosen = min;
      let didFit = false;
      // Step down from max -> min using exact DOM reflow (height + width guard)
      for (let size = max; size >= min; size -= step) {
        const lh = isCode ? 1.45 : getDisplayLineHeight(size, leadingKind);
        content.style.fontSize = `${size}px`;
        content.style.lineHeight = String(lh);
        content.style.setProperty('--folio-fs', `${size}px`);
        if (content.scrollHeight <= targetMaxH && content.scrollWidth <= availableW + 2) {
          chosen = size;
          didFit = true;
          break;
        }
      }

      content.style.fontSize = `${chosen}px`;
      content.style.lineHeight = String(isCode ? 1.45 : getDisplayLineHeight(chosen, leadingKind));
      content.style.setProperty('--folio-fs', `${chosen}px`);
      setFittedSize(chosen);
      setIsOverflowing(!didFit);
      onOverflowChange?.(!didFit);
    }, [contentSignature, isCode, isList, leadingKind, onOverflowChange, presetKind, ratio]);

    const fontSize = fittedSize;
    const lineHeight = isCode ? 1.45 : getDisplayLineHeight(fontSize, leadingKind);

    /** Renders a verbatim code block (with optional lead-in sentence) in self-hosted JetBrains Mono. */
    const renderCodeBlock = (darkSurface: boolean) => {
      const codeBlock = activeBlocks[0];
      const codeText = codeBlock.code ?? codeBlock.text;
      const leadIn = codeBlock.leadIn;
      const surfaceBg = darkSurface ? 'rgba(255,255,255,0.06)' : 'rgba(27,26,24,0.05)';
      const surfaceBorder = darkSurface ? 'rgba(255,255,255,0.14)' : 'rgba(27,26,24,0.14)';

      return (
        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '0.65em' }}>
          {leadIn && (
            <p
              className="editorial-text"
              style={{
                margin: 0,
                fontFamily: preset.metaFont,
                fontSize: '0.92em',
                lineHeight: 1.35,
                color: darkSurface ? 'rgba(247,243,236,0.9)' : preset.textColor,
                textAlign: 'left',
              }}
            >
              {leadIn}
            </p>
          )}
          <pre
            style={{
              margin: 0,
              padding: '0.85em 1em',
              backgroundColor: surfaceBg,
              border: `1px solid ${surfaceBorder}`,
              borderRadius: 6,
              fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
              fontSize: '0.82em',
              lineHeight: 1.5,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              color: darkSurface ? '#F2F0EB' : preset.textColor,
              textAlign: 'left',
              boxSizing: 'border-box',
              width: '100%',
            }}
          >
            <code>{codeText}</code>
          </pre>
        </div>
      );
    };

    /** Renders single or joined multi-paragraph verbatim text with click-to-highlight. */
    const renderSegments = (darkSurface: boolean, wrapQuotes = false) => {
      if (segments.length === 1) {
        const seg = segments[0];
        return (
          <p
            className="editorial-text"
            style={{
              margin: 0,
              fontSize: 'inherit',
              lineHeight: 'inherit',
              textAlign: 'left',
            }}
          >
            {wrapQuotes && seg.quoteChar ? (
              <span style={{ color: preset.surface === 'photo' ? photoPalette.accent : effectiveAccent }}>
                {seg.quoteChar}
              </span>
            ) : null}
            <HighlightedText
              text={seg.body}
              blockId={seg.blockId}
              scopeKey="main"
              highlights={highlights}
              isDarkSurface={darkSurface}
              onToggleWord={onToggleWord}
              interactive={!exportMode}
            />
            {wrapQuotes && seg.quoteChar ? (
              <span style={{ color: preset.surface === 'photo' ? photoPalette.accent : effectiveAccent }}>
                ”
              </span>
            ) : null}
          </p>
        );
      }

      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.52em', textAlign: 'left' }}>
          {segments.map((seg, idx) => (
            <p
              key={seg.blockId}
              className="editorial-text"
              style={{
                margin: 0,
                fontSize: 'inherit',
                lineHeight: 'inherit',
                textAlign: 'left',
              }}
            >
              {wrapQuotes && idx === 0 && seg.quoteChar ? (
                <span style={{ color: preset.surface === 'photo' ? photoPalette.accent : effectiveAccent }}>
                  {seg.quoteChar}
                </span>
              ) : null}
              <HighlightedText
                text={seg.body}
                blockId={seg.blockId}
                scopeKey="main"
                highlights={highlights}
                isDarkSurface={darkSurface}
                onToggleWord={onToggleWord}
                interactive={!exportMode}
              />
              {wrapQuotes && idx === segments.length - 1 && seg.quoteChar ? (
                <span style={{ color: preset.surface === 'photo' ? photoPalette.accent : effectiveAccent }}>
                  ”
                </span>
              ) : null}
            </p>
          ))}
        </div>
      );
    };

    const renderListItems = (
      darkSurface: boolean,
      numeralFont: string,
      numeralColor: string,
      ordered: boolean,
      divided: boolean
    ) => (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: divided ? 0 : '0.46em',
          width: '100%',
        }}
      >
        {listItems.slice(0, 6).map((item, idx) => (
          <div
            key={idx}
            style={{
              display: 'flex',
              alignItems: 'baseline',
              gap: divided ? (isWide ? 24 : 30) : 20,
              paddingTop: divided ? (idx === 0 ? '0.08em' : '0.36em') : 0,
              paddingBottom:
                divided && idx < Math.min(listItems.length, 6) - 1 ? '0.36em' : 0,
              borderBottom:
                divided && idx < Math.min(listItems.length, 6) - 1
                  ? `1px solid ${preset.ruleColor}`
                  : 'none',
            }}
          >
            <span
              className="tabular-nums"
              style={{
                fontFamily: numeralFont,
                color: numeralColor,
                fontSize: divided ? '1.08em' : '0.9em',
                lineHeight: 1.05,
                minWidth: ordered ? (divided ? '1.5em' : '1.4em') : '0.9em',
                flexShrink: 0,
              }}
            >
              {ordered ? String(idx + 1).padStart(2, '0') : '—'}
            </span>
            <span className="editorial-text" style={{ flex: 1, textAlign: 'left' }}>
              <HighlightedText
                text={item}
                blockId={activeBlocks[0].id}
                scopeKey={`item-${idx}`}
                highlights={highlights}
                isDarkSurface={darkSurface}
                onToggleWord={onToggleWord}
                interactive={!exportMode}
              />
            </span>
          </div>
        ))}
      </div>
    );

    const renderEditorialPaper = () => (
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: '100%',
          height: '100%',
          padding: `${padY}px ${padX}px`,
          boxSizing: 'border-box',
        }}
      >
        {/* Quiet top masthead */}
        {(publicationLabel || formattedDate) && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: publicationLabel ? 'space-between' : 'flex-end',
              gap: 20,
              paddingBottom: isWide ? 14 : 18,
              borderBottom: `1px solid ${preset.ruleColor}`,
              opacity: 0.85,
              fontFamily: preset.metaFont,
              fontSize: isWide ? 15 : 17,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              fontWeight: 500,
              color: preset.secondaryTextColor,
              flexShrink: 0,
            }}
          >
            {publicationLabel && <span>{publicationLabel}</span>}
            {formattedDate && (
              <span style={{ letterSpacing: '0.09em', fontWeight: 400 }}>{formattedDate}</span>
            )}
          </div>
        )}

        {/* Hero pull quote slot */}
        <div
          ref={bodySlotRef}
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: isOverflowing ? 'flex-start' : 'center',
            paddingTop: isWide ? 22 : 30,
            paddingBottom: isWide ? 22 : 30,
            overflow: 'hidden',
          }}
        >
          <div
            ref={measureContentRef}
            style={{
              position: 'relative',
              fontFamily: isList || isCode ? preset.metaFont : preset.bodyFont,
              fontSize,
              lineHeight,
              letterSpacing: !isList && !isCode && fontSize >= 56 ? '-0.024em' : '-0.012em',
              color: preset.textColor,
              paddingLeft: !isList && !isCode && displayQuoteChar ? '0.68em' : 0,
              ['--folio-fs' as string]: `${fontSize}px`,
            }}
          >
            {isCode ? (
              renderCodeBlock(false)
            ) : isList ? (
              renderListItems(
                false,
                preset.headlineFont,
                effectiveAccent,
                Boolean(activeBlocks[0].ordered),
                false
              )
            ) : (
              <>
                {displayQuoteChar && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: '-0.02em',
                      top: '-0.22em',
                      fontFamily: preset.headlineFont,
                      fontSize: '1.95em',
                      lineHeight: 0.9,
                      color: effectiveAccent,
                      opacity: 0.9,
                      userSelect: 'none',
                    }}
                  >
                    {displayQuoteChar}
                  </span>
                )}
                {renderSegments(false, false)}
              </>
            )}
          </div>
        </div>

        {/* Quiet footer attribution (no stray section sign; hidden if empty) */}
        {(showAuthorLine || showHeading) && (
          <div
            style={{
              paddingTop: isWide ? 14 : 18,
              borderTop: `1px solid ${preset.ruleColor}`,
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: showAuthorLine ? 'space-between' : 'flex-end',
              gap: 24,
              flexShrink: 0,
              fontFamily: preset.metaFont,
            }}
          >
            {showAuthorLine && (
              <div style={{ minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'nowrap', flexShrink: 0 }}>
                <span
                  style={{
                    fontSize: isWide ? 19 : 21,
                    fontWeight: 500,
                    letterSpacing: '-0.01em',
                    color: preset.textColor,
                    flexShrink: 0,
                  }}
                >
                  {authorLine || handleLine}
                </span>
                {authorLine && handleLine && (
                  <span
                    style={{
                      fontSize: isWide ? 16 : 17,
                      color: preset.secondaryTextColor,
                      flexShrink: 0,
                    }}
                  >
                    {handleLine}
                  </span>
                )}
              </div>
            )}
            {showHeading && (
              <span
                style={{
                  fontSize: titleFontSize(isWide ? 16 : 17),
                  lineHeight: 1.24,
                  color: preset.secondaryTextColor,
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                  maxWidth: showAuthorLine ? '62%' : '100%',
                  textAlign: 'right',
                }}
              >
                {essay.title}
              </span>
            )}
          </div>
        )}
      </div>
    );

    const renderBookExcerpt = () => {
      const outerPad = isLinkPreview ? 20 : isWide ? 24 : isStory ? 56 : 44;
      const innerPadX = isWide ? 40 : isStory ? 76 : isTall ? 72 : 70;
      const innerPadY = isLinkPreview ? 18 : isWide ? 24 : isStory ? 84 : 54;
      const hasBookHeader = showHeading || Boolean(publicationLabel);
      const hasBookFooter = showAuthorLine || Boolean(formattedDate) || Boolean(publicationLabel);

      return (
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            width: '100%',
            height: '100%',
            padding: outerPad,
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              width: '100%',
              height: '100%',
              border: `1px solid ${preset.ruleColor}`,
              padding: `${innerPadY}px ${innerPadX}px`,
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            {/* Running header */}
            {hasBookHeader && (
              <div
                style={{
                  textAlign: 'center',
                  fontFamily: preset.metaFont,
                  fontSize: titleFontSize(isWide ? 14 : 15),
                  letterSpacing: '0.16em',
                  textTransform: 'uppercase',
                  color: preset.secondaryTextColor,
                  lineHeight: 1.28,
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                  flexShrink: 0,
                }}
              >
                {showHeading ? essay.title : publicationLabel}
              </div>
            )}

            {/* Strictly left-aligned literary body (no negative text-indent clipping) */}
            <div
              ref={bodySlotRef}
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: isOverflowing ? 'flex-start' : 'center',
                paddingTop: isWide ? 8 : 28,
                paddingBottom: isWide ? 8 : 28,
                overflow: 'hidden',
              }}
            >
              <div
                ref={measureContentRef}
                style={{
                  width: '100%',
                  fontFamily: isCode ? preset.metaFont : preset.bodyFont,
                  fontSize,
                  lineHeight,
                  fontStyle: !isList && !isCode && leadSegment?.type === 'quote' ? 'italic' : 'normal',
                  letterSpacing: !isList && !isCode && fontSize >= 88 ? '-0.024em' : '-0.008em',
                  color: preset.textColor,
                  textAlign: 'left',
                  textIndent: 0,
                }}
              >
                {isCode
                  ? renderCodeBlock(false)
                  : isList
                    ? renderListItems(
                        false,
                        preset.bodyFont,
                        effectiveAccent,
                        Boolean(activeBlocks[0].ordered),
                        false
                      )
                    : renderSegments(false, Boolean(displayQuoteChar))}
              </div>
            </div>

            {/* Literary folio footer */}
            {hasBookFooter && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                  textAlign: 'center',
                  flexShrink: 0,
                }}
              >
                <div
                  style={{
                    width: 36,
                    height: 1.5,
                    backgroundColor: effectiveAccent,
                    opacity: 0.65,
                    marginBottom: 4,
                  }}
                />
                {(showAuthorLine || Boolean(formattedDate)) && (
                  <div
                    style={{
                      fontFamily: preset.bodyFont,
                      fontStyle: 'italic',
                      fontSize: isWide ? 21 : 23,
                      color: preset.textColor,
                    }}
                  >
                    {showAuthorLine ? authorLine || handleLine : ''}
                    {showAuthorLine && authorLine && handleLine ? (
                      <span style={{ color: preset.secondaryTextColor, fontStyle: 'normal', fontSize: 16 }}>
                        {'  '}
                        {handleLine}
                      </span>
                    ) : null}
                    {showAuthorLine && formattedDate ? (
                      <span style={{ color: preset.secondaryTextColor, fontStyle: 'normal', fontSize: 16 }}>
                        {'  ·  '}
                        {formattedDate}
                      </span>
                    ) : null}
                    {!showAuthorLine && formattedDate ? formattedDate : null}
                  </div>
                )}
                {publicationLabel && (
                  <div
                    style={{
                      fontFamily: preset.metaFont,
                      fontSize: 13,
                      letterSpacing: '0.16em',
                      textTransform: 'uppercase',
                      color: preset.secondaryTextColor,
                    }}
                  >
                    {publicationLabel}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      );
    };

    const renderDarkTechMinimal = () => (
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: '100%',
          height: '100%',
          padding: `${padY}px ${padX}px`,
          boxSizing: 'border-box',
        }}
      >
        {/* Minimal header */}
        {(publicationLabel || formattedDate) && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: publicationLabel ? 'space-between' : 'flex-end',
              fontFamily: preset.metaFont,
              fontSize: isWide ? 14 : 15,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color: preset.secondaryTextColor,
              flexShrink: 0,
            }}
          >
            {publicationLabel && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span
                  style={{
                    width: 22,
                    height: 2,
                    backgroundColor: effectiveAccent,
                    display: 'inline-block',
                  }}
                />
                <span>{publicationLabel}</span>
              </div>
            )}
            {formattedDate && <span className="tabular-nums">{formattedDate}</span>}
          </div>
        )}

        {/* Hero Geist 500 statement */}
        <div
          ref={bodySlotRef}
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: isOverflowing ? 'flex-start' : 'center',
            paddingTop: isWide ? 24 : 34,
            paddingBottom: isWide ? 24 : 34,
            overflow: 'hidden',
          }}
        >
          <div
            ref={measureContentRef}
            style={{
              borderLeft: `3px solid ${effectiveAccent}`,
              paddingLeft: isWide ? 32 : 38,
              fontFamily: preset.bodyFont,
              fontWeight: 500,
              fontSize,
              lineHeight,
              letterSpacing: fontSize >= 56 ? '-0.032em' : '-0.02em',
              color: preset.textColor,
              textAlign: 'left',
            }}
          >
            {isCode
              ? renderCodeBlock(true)
              : isList
                ? renderListItems(
                    true,
                    preset.metaFont,
                    effectiveAccent,
                    Boolean(activeBlocks[0].ordered),
                    false
                  )
                : renderSegments(true, Boolean(displayQuoteChar))}
          </div>
        </div>

        {/* Crisp quiet footer */}
        {(showAuthorLine || showHeading) && (
          <div
            style={{
              borderTop: `1px solid ${preset.ruleColor}`,
              paddingTop: isWide ? 16 : 20,
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: showAuthorLine ? 'space-between' : 'flex-end',
              gap: 24,
              flexShrink: 0,
            }}
          >
            {showAuthorLine && (
              <div
                style={{
                  fontFamily: preset.bodyFont,
                  fontSize: isWide ? 19 : 21,
                  fontWeight: 500,
                  color: preset.textColor,
                  letterSpacing: '-0.015em',
                  flexShrink: 0,
                }}
              >
                {authorLine || handleLine}
                {authorLine && handleLine && (
                  <span
                    style={{
                      fontFamily: preset.metaFont,
                      fontSize: 15,
                      fontWeight: 400,
                      color: preset.secondaryTextColor,
                      marginLeft: 12,
                    }}
                  >
                    {handleLine}
                  </span>
                )}
              </div>
            )}
            {showHeading && (
              <div
                style={{
                  fontFamily: preset.metaFont,
                  fontSize: titleFontSize(14),
                  lineHeight: 1.28,
                  color: preset.secondaryTextColor,
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                  maxWidth: showAuthorLine ? '62%' : '100%',
                  textAlign: 'right',
                }}
              >
                {essay.title}
              </div>
            )}
          </div>
        )}
      </div>
    );

    const renderPhotoPalette = () => {
      const paletteSwatches = [
        essay.coverImagePalette?.lightVibrant,
        essay.coverImagePalette?.vibrant,
        essay.coverImagePalette?.muted,
        essay.coverImagePalette?.darkMuted,
      ].filter((c): c is string => Boolean(c));
      const hasPhotoHeader = Boolean(publicationLabel) || paletteSwatches.length > 0;
      const hasPhotoFooter = showAuthorLine || showHeading || Boolean(formattedDate);

      const coverPad = isWide ? 18 : 16;
      const imageBlock = (
        <div
          data-photo-cover-panel="true"
          data-photo-src={safePhotoSrc ?? ''}
          data-photo-surface={photoPalette.surface}
          data-photo-pad={String(coverPad)}
          style={{
            position: 'relative',
            overflow: 'hidden',
            backgroundColor: photoPalette.surface,
            ...(isWide
              ? { width: '44%', height: '100%', flexShrink: 0 }
              : { width: '100%', height: '42%', flexShrink: 0 }),
          }}
        >
          {safePhotoSrc ? (
            <>
              {/* Blurred backdrop of the same CORS-safe image so every ratio shows the whole cover cleanly */}
              <img
                src={safePhotoSrc}
                alt=""
                aria-hidden="true"
                crossOrigin={/^https?:\/\//i.test(safePhotoSrc) ? 'anonymous' : undefined}
                style={{
                  position: 'absolute',
                  inset: -24,
                  width: 'calc(100% + 48px)',
                  height: 'calc(100% + 48px)',
                  objectFit: 'cover',
                  filter: 'blur(22px) brightness(0.66) saturate(1.08)',
                  transform: 'scale(1.06)',
                  display: 'block',
                }}
              />
              <div
                style={{
                  position: 'relative',
                  zIndex: 1,
                  width: '100%',
                  height: '100%',
                  padding: coverPad,
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <img
                  src={safePhotoSrc}
                  alt={essay.title || 'Essay cover'}
                  crossOrigin={/^https?:\/\//i.test(safePhotoSrc) ? 'anonymous' : undefined}
                  style={{
                    maxWidth: '100%',
                    maxHeight: '100%',
                    width: 'auto',
                    height: 'auto',
                    objectFit: 'contain',
                    boxShadow: '0 6px 20px rgba(0, 0, 0, 0.30)',
                    display: 'block',
                  }}
                />
              </div>
            </>
          ) : (
            <div
              style={{
                width: '100%',
                height: '100%',
                background: `linear-gradient(135deg, ${photoPalette.surface}, ${photoPalette.accent})`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: preset.metaFont,
                fontSize: 18,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: 'rgba(247,243,236,0.6)',
              }}
            >
              {!exportMode && <span data-ui-only="true">Upload Cover Photo</span>}
            </div>
          )}
        </div>
      );

      return (
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: isWide ? 'row' : 'column',
            backgroundColor: photoPalette.surface,
          }}
        >
          {imageBlock}

          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              padding: isLinkPreview
                ? '36px 48px'
                : isWide
                  ? '44px 52px'
                  : isStory
                    ? '64px 72px 84px'
                    : isTall
                      ? '46px 64px 52px'
                      : '38px 60px 44px',
              boxSizing: 'border-box',
              minWidth: 0,
              minHeight: 0,
            }}
          >
            {/* Header + extracted palette dots */}
            {hasPhotoHeader && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: publicationLabel ? 'space-between' : 'flex-end',
                  gap: 16,
                  flexShrink: 0,
                }}
              >
                {publicationLabel && (
                  <span
                    style={{
                      fontFamily: preset.metaFont,
                      fontSize: isWide ? 14 : 15,
                      letterSpacing: '0.14em',
                      textTransform: 'uppercase',
                      color: photoPalette.accent,
                      fontWeight: 500,
                    }}
                  >
                    {publicationLabel}
                  </span>
                )}
                {paletteSwatches.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {paletteSwatches.slice(0, 4).map((hex, i) => (
                      <span
                        key={i}
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: '999px',
                          backgroundColor: hex,
                          border: '1px solid rgba(255,255,255,0.22)',
                          display: 'inline-block',
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Auto-fitted quote slot (no negative text-indent clipping) */}
            <div
              ref={bodySlotRef}
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: isOverflowing ? 'flex-start' : 'center',
                paddingTop: 18,
                paddingBottom: 18,
                overflow: 'hidden',
              }}
            >
              <div
                ref={measureContentRef}
                style={{
                  fontFamily: isList || isCode ? preset.metaFont : preset.bodyFont,
                  fontSize,
                  lineHeight,
                  letterSpacing: !isList && !isCode && fontSize >= 48 ? '-0.02em' : '-0.012em',
                  color: photoPalette.text,
                  textAlign: 'left',
                  textIndent: 0,
                }}
              >
                {isCode
                  ? renderCodeBlock(true)
                  : isList
                    ? renderListItems(
                        true,
                        preset.metaFont,
                        photoPalette.accent,
                        Boolean(activeBlocks[0].ordered),
                        false
                      )
                    : renderSegments(true, Boolean(displayQuoteChar))}
              </div>
            </div>

            {/* Quiet footer */}
            {hasPhotoFooter && (
              <div
                style={{
                  borderTop: `1px solid ${photoPalette.rule}`,
                  paddingTop: 14,
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: showAuthorLine || showHeading ? 'space-between' : 'flex-end',
                  gap: 20,
                  flexShrink: 0,
                }}
              >
                {(showAuthorLine || showHeading) && (
                  <div style={{ minWidth: 0, flex: 1 }}>
                    {showAuthorLine && (
                      <div
                        style={{
                          fontFamily: preset.metaFont,
                          fontSize: isWide ? 18 : 19,
                          fontWeight: 500,
                          color: photoPalette.text,
                          display: 'flex',
                          alignItems: 'baseline',
                          gap: 10,
                          flexWrap: 'wrap',
                        }}
                      >
                        <span>{authorLine || handleLine}</span>
                        {authorLine && handleLine && (
                          <span
                            style={{
                              fontSize: isWide ? 15 : 16,
                              fontWeight: 400,
                              color: photoPalette.secondaryText,
                            }}
                          >
                            {handleLine}
                          </span>
                        )}
                      </div>
                    )}
                    {showHeading && (
                      <div
                        style={{
                          fontFamily: preset.metaFont,
                          fontSize: titleFontSize(isWide ? 14 : 15),
                          lineHeight: 1.26,
                          color: photoPalette.secondaryText,
                          marginTop: showAuthorLine ? 3 : 0,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {essay.title}
                      </div>
                    )}
                  </div>
                )}
                {formattedDate && (
                  <span
                    style={{
                      fontFamily: preset.metaFont,
                      fontSize: 14,
                      color: photoPalette.secondaryText,
                      flexShrink: 0,
                    }}
                  >
                    {formattedDate}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      );
    };

    const renderListFramework = () => {
      const hasListHeader = Boolean(publicationLabel) || isList || Boolean(formattedDate) || showHeading;
      const hasListFooter = showAuthorLine || Boolean(publicationLabel) || Boolean(formattedDate);

      return (
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            width: '100%',
            height: '100%',
            padding: `${isLinkPreview ? 24 : isWide ? 30 : isStory ? 96 : 62}px ${isWide ? 44 : padX}px`,
            boxSizing: 'border-box',
          }}
        >
          {/* Top header */}
          {hasListHeader && (
            <div style={{ flexShrink: 0 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: publicationLabel ? 'space-between' : 'flex-end',
                  fontFamily: preset.metaFont,
                  fontSize: isWide ? 14 : 16,
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  color: effectiveAccent,
                  fontWeight: 600,
                }}
              >
                {publicationLabel && <span>{publicationLabel}</span>}
                <span style={{ color: preset.secondaryTextColor, fontWeight: 400 }}>
                  {isList
                    ? `${listItems.length} ${activeBlocks[0].ordered ? 'Principles' : 'Points'}`
                    : formattedDate ?? ''}
                </span>
              </div>

              {showHeading && (
                <h2
                  style={{
                    margin: `${isWide ? 8 : 18}px 0 0`,
                    fontFamily: preset.headlineFont,
                    fontSize: isLinkPreview ? 30 : isWide ? 34 : isStory ? 56 : isTall ? 52 : 46,
                    fontWeight: 400,
                    lineHeight: 1.06,
                    letterSpacing: '-0.024em',
                    color: preset.textColor,
                    textWrap: 'balance',
                  }}
                >
                  {essay.title}
                </h2>
              )}

              <div
                style={{
                  height: 2,
                  backgroundColor: preset.textColor,
                  marginTop: isWide ? 10 : 22,
                  opacity: 0.85,
                }}
              />
            </div>
          )}

          {/* Real list items or code block (App guards non-list blocks from using List preset) */}
          <div
            ref={bodySlotRef}
            style={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: isOverflowing ? 'flex-start' : 'center',
              paddingTop: isWide ? 8 : 20,
              paddingBottom: isWide ? 8 : 20,
              overflow: 'hidden',
            }}
          >
            <div
              ref={measureContentRef}
              style={{
                fontFamily: isCode ? preset.metaFont : preset.bodyFont,
                fontSize,
                lineHeight,
                letterSpacing: '-0.012em',
                color: preset.textColor,
                textAlign: 'left',
                width: '100%',
              }}
            >
              {isCode
                ? renderCodeBlock(false)
                : isList
                  ? renderListItems(
                      false,
                      preset.headlineFont,
                      effectiveAccent,
                      Boolean(activeBlocks[0].ordered),
                      true
                    )
                  : renderSegments(false, Boolean(displayQuoteChar))}
            </div>
          </div>

          {/* Footer */}
          {hasListFooter && (
            <div
              style={{
                borderTop: `1px solid ${preset.ruleColor}`,
                paddingTop: isWide ? 14 : 18,
                display: 'flex',
                alignItems: 'center',
                justifyContent: showAuthorLine || publicationLabel ? 'space-between' : 'flex-end',
                fontFamily: preset.metaFont,
                fontSize: isWide ? 17 : 18,
                color: preset.secondaryTextColor,
                flexShrink: 0,
              }}
            >
              {(showAuthorLine || publicationLabel) && (
                <span>
                  {showAuthorLine ? (
                    <>
                      <strong style={{ color: preset.textColor, fontWeight: 600 }}>
                        {authorLine}
                      </strong>
                      {handleLine ? ` · ${handleLine}` : ''}
                      {publicationLabel && publicationLabel !== authorLine
                        ? ` · ${publicationLabel}`
                        : ''}
                    </>
                  ) : (
                    publicationLabel
                  )}
                </span>
              )}
              {formattedDate && <span>{formattedDate}</span>}
            </div>
          )}
        </div>
      );
    };

    const content = (() => {
      switch (preset.id) {
        case 'book-excerpt':
          return renderBookExcerpt();
        case 'dark-tech-minimal':
          return renderDarkTechMinimal();
        case 'photo-palette':
          return renderPhotoPalette();
        case 'list-framework':
          return renderListFramework();
        case 'editorial-paper':
        default:
          return renderEditorialPaper();
      }
    })();

    const outerBg = preset.surface === 'photo' ? photoPalette.surface : preset.background;

    const canvasNode = (
      <div
        ref={ref}
        data-overflowing={isOverflowing ? 'true' : 'false'}
        className={exportMode ? 'exporting-card' : 'card-print-shadow'}
        style={{
          width: spec.width,
          height: spec.height,
          backgroundColor: outerBg,
          position: 'relative',
          overflow: 'hidden',
          boxSizing: 'border-box',
          color: preset.textColor,
          transform: exportMode ? 'none' : `scale(${scale})`,
          transformOrigin: 'top left',
          borderRadius: exportMode ? 0 : 3,
          userSelect: 'none',
        }}
      >
        {content}
        <GrainOverlay
          opacity={preset.grainOpacity}
          idSuffix={`${preset.id}-${exportMode ? 'exp' : 'live'}`}
          dark={isDark}
        />
      </div>
    );

    if (exportMode) return canvasNode;

    return (
      <div
        style={{
          width: Math.round(spec.width * scale),
          height: Math.round(spec.height * scale),
          position: 'relative',
          flexShrink: 0,
        }}
      >
        {canvasNode}
      </div>
    );
  }
);

CardCanvas.displayName = 'CardCanvas';
