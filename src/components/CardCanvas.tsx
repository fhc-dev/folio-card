import React, { forwardRef, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
      scale = 1,
      exportMode = false,
    },
    ref
  ) => {
    const spec = RATIO_SPECS[ratio];
    const isWide = ratio === '16:9';
    const isTall = ratio === '4:5';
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
          : segments.reduce((sum, s) => sum + s.body.length, 0),
      [isList, listItems, segments]
    );

    const leadSegment = segments[0];
    const displayQuoteChar = !isList && leadSegment?.type === 'quote' ? leadSegment.quoteChar : leadSegment?.quoteChar;
    const publicationLabel = (essay.publication || 'Folio Edition').trim();
    const authorLine = essay.author?.trim() || 'Author';
    const handleLine = essay.authorHandle?.trim();
    const showHeading = showTitle && Boolean(essay.title?.trim());

    // Canonical paddings tuned to give the hero text maximum presence without edge crowding
    const padX = isWide ? 72 : isTall ? 78 : 76;
    const padY = isWide ? 50 : isTall ? 72 : 64;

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
      : computeQuoteFontSize(
          totalTextLen,
          ratio,
          presetKind === 'photo' ? 'photo' : leadingKind === 'sans' ? 'sans' : 'serif'
        );

    const bodySlotRef = useRef<HTMLDivElement | null>(null);
    const measureContentRef = useRef<HTMLDivElement | null>(null);
    const [fittedSize, setFittedSize] = useState<number>(fallbackSize);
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
        `${preset.id}|${ratio}|${showHeading ? essay.title : ''}|${showAuthor}|${showDate}|${isList ? listItems.join('~') : segments.map((s) => `${s.blockId}:${s.body}`).join('||')}|${fontEpoch}`,
      [essay.title, fontEpoch, isList, listItems, preset.id, ratio, segments, showAuthor, showDate, showHeading]
    );

    useLayoutEffect(() => {
      const slot = bodySlotRef.current;
      const content = measureContentRef.current;
      if (!slot || !content) return;

      const availableH = slot.clientHeight;
      if (availableH <= 0) return;

      const { max, min, step } = getAutoFitBounds(ratio, presetKind, isList);
      // Target comfortable breathing room so descenders/highlights never clip
      const targetMaxH = availableH * 0.94;

      let chosen = min;
      // Binary-friendly fast step down from max -> min using exact DOM reflow
      for (let size = max; size >= min; size -= step) {
        const lh = getDisplayLineHeight(size, leadingKind);
        content.style.fontSize = `${size}px`;
        content.style.lineHeight = String(lh);
        // Update CSS variable used by hanging quote marks / list numerals / paragraph gaps
        content.style.setProperty('--folio-fs', `${size}px`);
        if (content.scrollHeight <= targetMaxH) {
          chosen = size;
          break;
        }
      }

      content.style.fontSize = `${chosen}px`;
      content.style.lineHeight = String(getDisplayLineHeight(chosen, leadingKind));
      content.style.setProperty('--folio-fs', `${chosen}px`);
      setFittedSize(chosen);
    }, [contentSignature, isList, leadingKind, presetKind, ratio]);

    const fontSize = fittedSize;
    const lineHeight = getDisplayLineHeight(fontSize, leadingKind);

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
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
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
          <span>{publicationLabel}</span>
          {formattedDate && (
            <span style={{ letterSpacing: '0.09em', fontWeight: 400 }}>{formattedDate}</span>
          )}
        </div>

        {/* Hero pull quote slot */}
        <div
          ref={bodySlotRef}
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            paddingTop: isWide ? 22 : 30,
            paddingBottom: isWide ? 22 : 30,
            overflow: 'hidden',
          }}
        >
          <div
            ref={measureContentRef}
            style={{
              position: 'relative',
              fontFamily: isList ? preset.metaFont : preset.bodyFont,
              fontSize,
              lineHeight,
              letterSpacing: !isList && fontSize >= 56 ? '-0.024em' : '-0.012em',
              color: preset.textColor,
              paddingLeft: !isList && displayQuoteChar ? '0.68em' : 0,
              ['--folio-fs' as string]: `${fontSize}px`,
            }}
          >
            {isList ? (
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

        {/* Quiet footer attribution (no stray section sign) */}
        {(showAuthor || showHeading) && (
          <div
            style={{
              paddingTop: isWide ? 14 : 18,
              borderTop: `1px solid ${preset.ruleColor}`,
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              gap: 24,
              flexShrink: 0,
              fontFamily: preset.metaFont,
            }}
          >
            <div style={{ minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'nowrap' }}>
              {showAuthor && (
                <span
                  style={{
                    fontSize: isWide ? 19 : 21,
                    fontWeight: 500,
                    letterSpacing: '-0.01em',
                    color: preset.textColor,
                    flexShrink: 0,
                  }}
                >
                  {authorLine}
                </span>
              )}
              {showAuthor && handleLine && (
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
            {showHeading && (
              <span
                style={{
                  fontSize: isWide ? 16 : 17,
                  color: preset.secondaryTextColor,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '58%',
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
      const outerPad = isWide ? 34 : 44;
      const innerPadX = isWide ? 64 : isTall ? 72 : 70;
      const innerPadY = isWide ? 38 : 54;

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
            <div
              style={{
                textAlign: 'center',
                fontFamily: preset.metaFont,
                fontSize: isWide ? 14 : 15,
                letterSpacing: '0.2em',
                textTransform: 'uppercase',
                color: preset.secondaryTextColor,
                flexShrink: 0,
              }}
            >
              {showHeading ? essay.title : publicationLabel}
            </div>

            {/* Strictly left-aligned literary body */}
            <div
              ref={bodySlotRef}
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                paddingTop: isWide ? 20 : 28,
                paddingBottom: isWide ? 20 : 28,
                overflow: 'hidden',
              }}
            >
              <div
                ref={measureContentRef}
                style={{
                  width: '100%',
                  fontFamily: preset.bodyFont,
                  fontSize,
                  lineHeight,
                  fontStyle: !isList && leadSegment?.type === 'quote' ? 'italic' : 'normal',
                  letterSpacing: '-0.008em',
                  color: preset.textColor,
                  textAlign: 'left',
                  textIndent: !isList && displayQuoteChar ? '-0.36em' : 0,
                }}
              >
                {isList
                  ? renderListItems(
                      false,
                      preset.bodyFont,
                      effectiveAccent,
                      Boolean(activeBlocks[0].ordered),
                      false
                    )
                  : renderSegments(false, Boolean(leadSegment?.type === 'quote' && displayQuoteChar))}
              </div>
            </div>

            {/* Literary folio footer */}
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
              {(showAuthor || showDate) && (
                <div
                  style={{
                    fontFamily: preset.bodyFont,
                    fontStyle: 'italic',
                    fontSize: isWide ? 21 : 23,
                    color: preset.textColor,
                  }}
                >
                  {showAuthor ? authorLine : ''}
                  {showAuthor && showDate && formattedDate ? (
                    <span style={{ color: preset.secondaryTextColor, fontStyle: 'normal', fontSize: 16 }}>
                      {'  ·  '}
                      {formattedDate}
                    </span>
                  ) : null}
                  {!showAuthor && showDate && formattedDate ? formattedDate : null}
                </div>
              )}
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
            </div>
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
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontFamily: preset.metaFont,
            fontSize: isWide ? 14 : 15,
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            color: preset.secondaryTextColor,
            flexShrink: 0,
          }}
        >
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
          {formattedDate && <span className="tabular-nums">{formattedDate}</span>}
        </div>

        {/* Hero Switzer 500 statement */}
        <div
          ref={bodySlotRef}
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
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
            {isList
              ? renderListItems(
                  true,
                  preset.metaFont,
                  effectiveAccent,
                  Boolean(activeBlocks[0].ordered),
                  false
                )
              : renderSegments(true, false)}
          </div>
        </div>

        {/* Crisp quiet footer */}
        {(showAuthor || showHeading) && (
          <div
            style={{
              borderTop: `1px solid ${preset.ruleColor}`,
              paddingTop: isWide ? 16 : 20,
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              gap: 24,
              flexShrink: 0,
            }}
          >
            {showAuthor && (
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
                {authorLine}
                {handleLine && (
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
                  fontSize: 14,
                  color: preset.secondaryTextColor,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '58%',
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

      const imageBlock = (
        <div
          style={{
            position: 'relative',
            overflow: 'hidden',
            backgroundColor: '#1E1B18',
            ...(isWide
              ? { width: '42%', height: '100%', flexShrink: 0 }
              : { width: '100%', height: isTall ? '38%' : '37%', flexShrink: 0 }),
          }}
        >
          {safePhotoSrc ? (
            <img
              src={safePhotoSrc}
              alt={essay.title || 'Essay cover'}
              crossOrigin={/^https?:\/\//i.test(safePhotoSrc) ? 'anonymous' : undefined}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                display: 'block',
              }}
            />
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
              Upload Cover Photo
            </div>
          )}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: isWide
                ? `linear-gradient(to right, rgba(0,0,0,0) 74%, ${photoPalette.surface} 100%)`
                : `linear-gradient(to bottom, rgba(0,0,0,0) 70%, ${photoPalette.surface} 100%)`,
              opacity: 0.36,
              pointerEvents: 'none',
            }}
          />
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
              padding: isWide ? '44px 52px' : isTall ? '46px 64px 52px' : '38px 60px 44px',
              boxSizing: 'border-box',
              minWidth: 0,
              minHeight: 0,
            }}
          >
            {/* Header + extracted palette dots */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                flexShrink: 0,
              }}
            >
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

            {/* Auto-fitted quote slot filling panel richly */}
            <div
              ref={bodySlotRef}
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                paddingTop: 18,
                paddingBottom: 18,
                overflow: 'hidden',
              }}
            >
              <div
                ref={measureContentRef}
                style={{
                  fontFamily: isList ? preset.metaFont : preset.bodyFont,
                  fontSize,
                  lineHeight,
                  letterSpacing: !isList && fontSize >= 48 ? '-0.02em' : '-0.012em',
                  color: photoPalette.text,
                  textAlign: 'left',
                  textIndent: !isList && displayQuoteChar ? '-0.36em' : 0,
                }}
              >
                {isList
                  ? renderListItems(
                      true,
                      preset.metaFont,
                      photoPalette.accent,
                      Boolean(activeBlocks[0].ordered),
                      false
                    )
                  : renderSegments(true, Boolean(leadSegment?.type === 'quote' && displayQuoteChar))}
              </div>
            </div>

            {/* Quiet footer */}
            {(showAuthor || showHeading || formattedDate) && (
              <div
                style={{
                  borderTop: `1px solid ${photoPalette.rule}`,
                  paddingTop: 14,
                  display: 'flex',
                  alignItems: 'baseline',
                  justifyContent: 'space-between',
                  gap: 20,
                  flexShrink: 0,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  {showAuthor && (
                    <div
                      style={{
                        fontFamily: preset.metaFont,
                        fontSize: isWide ? 18 : 19,
                        fontWeight: 500,
                        color: photoPalette.text,
                      }}
                    >
                      {authorLine}
                    </div>
                  )}
                  {showHeading && (
                    <div
                      style={{
                        fontFamily: preset.metaFont,
                        fontSize: isWide ? 14 : 15,
                        color: photoPalette.secondaryText,
                        marginTop: showAuthor ? 3 : 0,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {essay.title}
                    </div>
                  )}
                </div>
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

    const renderListFramework = () => (
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: '100%',
          height: '100%',
          padding: `${isWide ? 44 : 62}px ${padX}px`,
          boxSizing: 'border-box',
        }}
      >
        {/* Top header */}
        <div style={{ flexShrink: 0 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontFamily: preset.metaFont,
              fontSize: isWide ? 14 : 16,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color: effectiveAccent,
              fontWeight: 600,
            }}
          >
            <span>{publicationLabel}</span>
            <span style={{ color: preset.secondaryTextColor, fontWeight: 400 }}>
              {isList
                ? `${listItems.length} ${activeBlocks[0].ordered ? 'Principles' : 'Notes'}`
                : formattedDate ?? 'Excerpt'}
            </span>
          </div>

          {showHeading && (
            <h2
              style={{
                margin: `${isWide ? 12 : 18}px 0 0`,
                fontFamily: preset.headlineFont,
                fontSize: isWide ? 40 : isTall ? 52 : 46,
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
              marginTop: isWide ? 16 : 22,
              opacity: 0.85,
            }}
          />
        </div>

        {/* Auto-fitted items or clean titled text card (no fake "01" item) */}
        <div
          ref={bodySlotRef}
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            paddingTop: isWide ? 14 : 20,
            paddingBottom: isWide ? 14 : 20,
            overflow: 'hidden',
          }}
        >
          <div
            ref={measureContentRef}
            style={{
              fontFamily: preset.bodyFont,
              fontSize,
              lineHeight,
              letterSpacing: '-0.012em',
              color: preset.textColor,
              textAlign: 'left',
              width: '100%',
            }}
          >
            {isList ? (
              renderListItems(
                false,
                preset.headlineFont,
                effectiveAccent,
                Boolean(activeBlocks[0].ordered),
                true
              )
            ) : (
              <div>
                {renderSegments(false, false)}
                <div
                  data-ui-only="true"
                  style={{
                    marginTop: 18,
                    fontSize: 16,
                    lineHeight: 1.3,
                    fontFamily: preset.metaFont,
                    color: preset.secondaryTextColor,
                    opacity: 0.78,
                  }}
                >
                  Pick a list block for numbered cards.
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        {(showAuthor || formattedDate) && (
          <div
            style={{
              borderTop: `1px solid ${preset.ruleColor}`,
              paddingTop: isWide ? 14 : 18,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontFamily: preset.metaFont,
              fontSize: isWide ? 17 : 18,
              color: preset.secondaryTextColor,
              flexShrink: 0,
            }}
          >
            <span>
              {showAuthor ? (
                <>
                  <strong style={{ color: preset.textColor, fontWeight: 600 }}>{authorLine}</strong>
                  {handleLine ? ` · ${handleLine}` : ''}
                </>
              ) : (
                publicationLabel
              )}
            </span>
            {formattedDate && <span>{formattedDate}</span>}
          </div>
        )}
      </div>
    );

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
