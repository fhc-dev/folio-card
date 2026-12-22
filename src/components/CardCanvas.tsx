import React, { forwardRef } from 'react';
import { toCorsSafeImageUrl } from '../lib/exportPng';
import {
  computeListFontSize,
  computeQuoteFontSize,
  derivePhotoPalette,
  formatEditorialDate,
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
  block: EssayBlock;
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
 * Inline SVG fractal noise overlay (3.5%–5% opacity) so paper grain survives
 * identically inside both live preview and 2x PNG rasterization.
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

    const { quoteChar, body: cleanBody } = stripLeadingQuoteMark(block.text);
    const displayQuoteChar = block.type === 'quote' ? (quoteChar ?? '“') : quoteChar;

    // Derive list items (fallback to verbatim block text if user switches non-list block onto List preset)
    const listItems =
      block.type === 'list' && block.items && block.items.length > 0
        ? block.items
        : block.text
            .split(/\n+/)
            .map((s) => s.trim())
            .filter(Boolean);

    const publicationLabel = (essay.publication || 'Folio Edition').trim();
    const authorLine = essay.author?.trim() || 'Author';
    const handleLine = essay.authorHandle?.trim();
    const showHeading = showTitle && essay.title && essay.title.trim().length > 0;

    // Padding tuned per canonical canvas aspect ratio
    const padX = isWide ? 84 : isTall ? 92 : 88;
    const padY = isWide ? 62 : isTall ? 88 : 76;

    const renderEditorialPaper = () => {
      const isList = block.type === 'list';
      const fontSize = isList
        ? computeListFontSize(listItems.length, listItems.join(' ').length, ratio)
        : computeQuoteFontSize(cleanBody.length, ratio, 'serif');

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
            padding: `${padY}px ${padX}px`,
            boxSizing: 'border-box',
          }}
        >
          {/* Top masthead */}
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 24,
                fontFamily: preset.metaFont,
                fontSize: isWide ? 18 : 20,
                letterSpacing: '0.13em',
                textTransform: 'uppercase',
                fontWeight: 500,
                color: preset.secondaryTextColor,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '999px',
                    backgroundColor: effectiveAccent,
                    display: 'inline-block',
                    flexShrink: 0,
                  }}
                />
                <span>{publicationLabel}</span>
              </div>
              {formattedDate && (
                <span style={{ letterSpacing: '0.08em', fontWeight: 400 }}>{formattedDate}</span>
              )}
            </div>
            <div
              style={{
                height: 1,
                backgroundColor: preset.ruleColor,
                marginTop: isWide ? 18 : 22,
              }}
            />
          </div>

          {/* Center body */}
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              paddingTop: isWide ? 24 : 36,
              paddingBottom: isWide ? 24 : 36,
            }}
          >
            {isList ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: isWide ? 18 : 24 }}>
                {showHeading && (
                  <div
                    style={{
                      fontFamily: preset.headlineFont,
                      fontSize: isWide ? 36 : 44,
                      lineHeight: 1.12,
                      letterSpacing: '-0.02em',
                      color: preset.textColor,
                      marginBottom: 8,
                    }}
                  >
                    {essay.title}
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: isWide ? 16 : 22 }}>
                  {listItems.slice(0, 6).map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: 22,
                        fontFamily: preset.metaFont,
                        fontSize,
                        lineHeight: 1.38,
                        color: preset.textColor,
                      }}
                    >
                      <span
                        style={{
                          fontFamily: preset.headlineFont,
                          color: effectiveAccent,
                          fontSize: fontSize * 1.05,
                          minWidth: 38,
                        }}
                      >
                        {block.ordered ? `${String(idx + 1).padStart(2, '0')}` : '—'}
                      </span>
                      <span className="editorial-text" style={{ flex: 1 }}>
                        <HighlightedText
                          text={item}
                          blockId={block.id}
                          scopeKey={`item-${idx}`}
                          highlights={highlights}
                          isDarkSurface={false}
                          onToggleWord={onToggleWord}
                          interactive={!exportMode}
                        />
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div
                style={{
                  position: 'relative',
                  paddingLeft: displayQuoteChar ? (isWide ? 42 : 48) : 0,
                  maxWidth: '100%',
                }}
              >
                {displayQuoteChar && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: -6,
                      top: isWide ? -18 : -24,
                      fontFamily: preset.headlineFont,
                      fontSize: fontSize * 2.1,
                      lineHeight: 1,
                      color: effectiveAccent,
                      opacity: 0.92,
                      userSelect: 'none',
                    }}
                  >
                    {displayQuoteChar}
                  </span>
                )}
                <p
                  className="editorial-text"
                  style={{
                    margin: 0,
                    fontFamily: preset.bodyFont,
                    fontSize,
                    lineHeight: fontSize > 52 ? 1.18 : 1.28,
                    letterSpacing: fontSize > 52 ? '-0.02em' : '-0.012em',
                    color: preset.textColor,
                  }}
                >
                  <HighlightedText
                    text={cleanBody}
                    blockId={block.id}
                    scopeKey="main"
                    highlights={highlights}
                    isDarkSurface={false}
                    onToggleWord={onToggleWord}
                    interactive={!exportMode}
                  />
                </p>
              </div>
            )}
          </div>

          {/* Footer attribution */}
          <div>
            <div
              style={{
                height: 1,
                backgroundColor: preset.ruleColor,
                marginBottom: isWide ? 18 : 22,
              }}
            />
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                gap: 28,
              }}
            >
              <div style={{ minWidth: 0 }}>
                {showAuthor && (
                  <div
                    style={{
                      fontFamily: preset.metaFont,
                      fontSize: isWide ? 22 : 24,
                      fontWeight: 600,
                      letterSpacing: '-0.01em',
                      color: preset.textColor,
                      lineHeight: 1.2,
                    }}
                  >
                    {authorLine}
                    {handleLine && (
                      <span
                        style={{
                          fontWeight: 400,
                          color: preset.secondaryTextColor,
                          marginLeft: 12,
                          fontSize: isWide ? 18 : 20,
                        }}
                      >
                        {handleLine}
                      </span>
                    )}
                  </div>
                )}
                {showHeading && !isList && (
                  <div
                    style={{
                      fontFamily: preset.metaFont,
                      fontSize: isWide ? 18 : 20,
                      color: preset.secondaryTextColor,
                      marginTop: showAuthor ? 5 : 0,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      maxWidth: isWide ? 760 : 680,
                    }}
                  >
                    {essay.title}
                  </div>
                )}
              </div>
              <div
                style={{
                  fontFamily: preset.headlineFont,
                  fontSize: isWide ? 24 : 26,
                  letterSpacing: '-0.02em',
                  color: preset.secondaryTextColor,
                  opacity: 0.72,
                  flexShrink: 0,
                }}
              >
                §
              </div>
            </div>
          </div>
        </div>
      );
    };

    const renderBookExcerpt = () => {
      const isList = block.type === 'list';
      const fontSize = isList
        ? computeListFontSize(listItems.length, listItems.join(' ').length, ratio)
        : Math.round(computeQuoteFontSize(cleanBody.length, ratio, 'serif') * 0.94);

      const outerPad = isWide ? 42 : 52;
      const innerPadX = isWide ? 78 : isTall ? 88 : 84;
      const innerPadY = isWide ? 44 : 68;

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
          {/* Delicate book plate border */}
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
              position: 'relative',
            }}
          >
            {/* Running header */}
            <div
              style={{
                textAlign: 'center',
                fontFamily: preset.metaFont,
                fontSize: isWide ? 15 : 16,
                letterSpacing: '0.2em',
                textTransform: 'uppercase',
                color: preset.secondaryTextColor,
              }}
            >
              {showHeading ? essay.title : publicationLabel}
            </div>

            {/* Literary page body */}
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: isList ? 'stretch' : 'flex-start',
                paddingTop: isWide ? 20 : 34,
                paddingBottom: isWide ? 20 : 34,
              }}
            >
              {isList ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: isWide ? 16 : 22 }}>
                  {listItems.slice(0, 6).map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: 20,
                        fontFamily: preset.bodyFont,
                        fontSize,
                        lineHeight: 1.38,
                        color: preset.textColor,
                      }}
                    >
                      <span
                        style={{
                          fontStyle: 'italic',
                          color: effectiveAccent,
                          minWidth: 32,
                          fontSize: fontSize * 0.98,
                        }}
                      >
                        {block.ordered ? `${idx + 1}.` : '·'}
                      </span>
                      <span className="editorial-text" style={{ flex: 1 }}>
                        <HighlightedText
                          text={item}
                          blockId={block.id}
                          scopeKey={`item-${idx}`}
                          highlights={highlights}
                          isDarkSurface={false}
                          onToggleWord={onToggleWord}
                          interactive={!exportMode}
                        />
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ width: '100%' }}>
                  <div
                    style={{
                      width: 44,
                      height: 2,
                      backgroundColor: effectiveAccent,
                      marginBottom: isWide ? 24 : 32,
                      opacity: 0.72,
                    }}
                  />
                  <p
                    className="editorial-text"
                    style={{
                      margin: 0,
                      fontFamily: preset.bodyFont,
                      fontSize,
                      fontStyle: block.type === 'quote' ? 'italic' : 'normal',
                      fontWeight: 400,
                      lineHeight: fontSize > 48 ? 1.24 : 1.34,
                      letterSpacing: '-0.008em',
                      color: preset.textColor,
                      textIndent: block.type === 'quote' && displayQuoteChar ? '-0.38em' : 0,
                    }}
                  >
                    {block.type === 'quote' && displayQuoteChar ? displayQuoteChar : ''}
                    <HighlightedText
                      text={cleanBody}
                      blockId={block.id}
                      scopeKey="main"
                      highlights={highlights}
                      isDarkSurface={false}
                      onToggleWord={onToggleWord}
                      interactive={!exportMode}
                    />
                    {block.type === 'quote' && displayQuoteChar ? '”' : ''}
                  </p>
                </div>
              )}
            </div>

            {/* Book folio footer */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
                textAlign: 'center',
              }}
            >
              {(showAuthor || showDate) && (
                <div
                  style={{
                    fontFamily: preset.bodyFont,
                    fontStyle: 'italic',
                    fontSize: isWide ? 22 : 25,
                    color: preset.textColor,
                  }}
                >
                  {showAuthor ? authorLine : ''}
                  {showAuthor && showDate && formattedDate ? (
                    <span style={{ color: preset.secondaryTextColor, fontStyle: 'normal', fontSize: 18 }}>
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
                  fontSize: 14,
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

    const renderDarkTechMinimal = () => {
      const isList = block.type === 'list';
      const fontSize = isList
        ? computeListFontSize(listItems.length, listItems.join(' ').length, ratio)
        : computeQuoteFontSize(cleanBody.length, ratio, 'sans');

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
            padding: `${padY}px ${padX}px`,
            boxSizing: 'border-box',
          }}
        >
          {/* Crisp top bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontFamily: preset.metaFont,
              fontSize: isWide ? 16 : 17,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: preset.secondaryTextColor,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <span
                style={{
                  width: 24,
                  height: 2,
                  backgroundColor: effectiveAccent,
                  display: 'inline-block',
                }}
              />
              <span>{publicationLabel}</span>
            </div>
            <span className="tabular-nums">{formattedDate ?? ratio}</span>
          </div>

          {/* Center statement with crisp vertical accent line */}
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              paddingTop: isWide ? 24 : 36,
              paddingBottom: isWide ? 24 : 36,
            }}
          >
            <div
              style={{
                borderLeft: `3px solid ${effectiveAccent}`,
                paddingLeft: isWide ? 34 : 40,
              }}
            >
              {isList ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: isWide ? 18 : 24 }}>
                  {showHeading && (
                    <div
                      style={{
                        fontFamily: preset.headlineFont,
                        fontSize: isWide ? 32 : 38,
                        fontWeight: 600,
                        letterSpacing: '-0.025em',
                        color: preset.textColor,
                        marginBottom: 4,
                      }}
                    >
                      {essay.title}
                    </div>
                  )}
                  {listItems.slice(0, 6).map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: 20,
                        fontFamily: preset.bodyFont,
                        fontSize,
                        lineHeight: 1.38,
                        color: preset.textColor,
                        letterSpacing: '-0.015em',
                      }}
                    >
                      <span
                        className="tabular-nums"
                        style={{
                          fontFamily: preset.metaFont,
                          fontSize: fontSize * 0.65,
                          color: effectiveAccent,
                          minWidth: 32,
                        }}
                      >
                        {block.ordered ? String(idx + 1).padStart(2, '0') : '→'}
                      </span>
                      <span className="editorial-text" style={{ flex: 1 }}>
                        <HighlightedText
                          text={item}
                          blockId={block.id}
                          scopeKey={`item-${idx}`}
                          highlights={highlights}
                          isDarkSurface={true}
                          onToggleWord={onToggleWord}
                          interactive={!exportMode}
                        />
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p
                  className="editorial-text"
                  style={{
                    margin: 0,
                    fontFamily: preset.bodyFont,
                    fontSize,
                    fontWeight: fontSize > 44 ? 500 : 400,
                    lineHeight: fontSize > 48 ? 1.2 : 1.32,
                    letterSpacing: fontSize > 44 ? '-0.028em' : '-0.015em',
                    color: preset.textColor,
                  }}
                >
                  <HighlightedText
                    text={cleanBody}
                    blockId={block.id}
                    scopeKey="main"
                    highlights={highlights}
                    isDarkSurface={true}
                    onToggleWord={onToggleWord}
                    interactive={!exportMode}
                  />
                </p>
              )}
            </div>
          </div>

          {/* Crisp minimal footer */}
          <div
            style={{
              borderTop: `1px solid ${preset.ruleColor}`,
              paddingTop: isWide ? 20 : 24,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 24,
            }}
          >
            <div style={{ minWidth: 0 }}>
              {showAuthor && (
                <div
                  style={{
                    fontFamily: preset.bodyFont,
                    fontSize: isWide ? 21 : 23,
                    fontWeight: 500,
                    color: preset.textColor,
                    letterSpacing: '-0.01em',
                  }}
                >
                  {authorLine}
                  {handleLine && (
                    <span
                      style={{
                        fontFamily: preset.metaFont,
                        fontSize: 16,
                        fontWeight: 400,
                        color: preset.secondaryTextColor,
                        marginLeft: 14,
                      }}
                    >
                      {handleLine}
                    </span>
                  )}
                </div>
              )}
              {showHeading && !isList && (
                <div
                  style={{
                    fontFamily: preset.metaFont,
                    fontSize: 16,
                    color: preset.secondaryTextColor,
                    marginTop: showAuthor ? 6 : 0,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    maxWidth: isWide ? 740 : 660,
                  }}
                >
                  {essay.title}
                </div>
              )}
            </div>
            <div
              className="tabular-nums"
              style={{
                fontFamily: preset.metaFont,
                fontSize: 14,
                letterSpacing: '0.1em',
                color: effectiveAccent,
                textTransform: 'uppercase',
                flexShrink: 0,
              }}
            >
              {block.type}
            </div>
          </div>
        </div>
      );
    };

    const renderPhotoPalette = () => {
      const isList = block.type === 'list';
      const fontSize = isList
        ? Math.round(computeListFontSize(listItems.length, listItems.join(' ').length, ratio) * 0.9)
        : computeQuoteFontSize(cleanBody.length, ratio, 'photo');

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
              ? { width: '44%', height: '100%', flexShrink: 0 }
              : { width: '100%', height: isTall ? '44%' : '42%', flexShrink: 0 }),
          }}
        >
          {safePhotoSrc ? (
            <img
              src={safePhotoSrc}
              alt={essay.title || 'Essay cover'}
              crossOrigin={
                /^https?:\/\//i.test(safePhotoSrc) ? 'anonymous' : undefined
              }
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
          {/* Subtle seam fade toward palette band */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: isWide
                ? `linear-gradient(to right, rgba(0,0,0,0) 72%, ${photoPalette.surface} 100%)`
                : `linear-gradient(to bottom, rgba(0,0,0,0) 68%, ${photoPalette.surface} 100%)`,
              opacity: 0.42,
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
              padding: isWide ? '56px 64px' : isTall ? '54px 76px 68px' : '42px 72px 54px',
              boxSizing: 'border-box',
              minWidth: 0,
              minHeight: 0,
            }}
          >
            {/* Header + mini cover palette dots */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
              }}
            >
              <span
                style={{
                  fontFamily: preset.metaFont,
                  fontSize: isWide ? 15 : 17,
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
                        width: 10,
                        height: 10,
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

            {/* Body */}
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                paddingTop: 18,
                paddingBottom: 18,
              }}
            >
              {isList ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {listItems.slice(0, 5).map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: 16,
                        fontFamily: preset.metaFont,
                        fontSize,
                        lineHeight: 1.36,
                        color: photoPalette.text,
                      }}
                    >
                      <span style={{ color: photoPalette.accent, fontWeight: 500 }}>
                        {block.ordered ? `${idx + 1}.` : '—'}
                      </span>
                      <span className="editorial-text" style={{ flex: 1 }}>
                        <HighlightedText
                          text={item}
                          blockId={block.id}
                          scopeKey={`item-${idx}`}
                          highlights={highlights}
                          isDarkSurface={true}
                          onToggleWord={onToggleWord}
                          interactive={!exportMode}
                        />
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p
                  className="editorial-text"
                  style={{
                    margin: 0,
                    fontFamily: preset.bodyFont,
                    fontSize,
                    lineHeight: fontSize > 42 ? 1.2 : 1.3,
                    letterSpacing: '-0.015em',
                    color: photoPalette.text,
                    textIndent: block.type === 'quote' && displayQuoteChar ? '-0.4em' : 0,
                  }}
                >
                  {block.type === 'quote' && displayQuoteChar ? (
                    <span style={{ color: photoPalette.accent }}>{displayQuoteChar}</span>
                  ) : null}
                  <HighlightedText
                    text={cleanBody}
                    blockId={block.id}
                    scopeKey="main"
                    highlights={highlights}
                    isDarkSurface={true}
                    onToggleWord={onToggleWord}
                    interactive={!exportMode}
                  />
                  {block.type === 'quote' && displayQuoteChar ? (
                    <span style={{ color: photoPalette.accent }}>”</span>
                  ) : null}
                </p>
              )}
            </div>

            {/* Footer */}
            <div
              style={{
                borderTop: `1px solid ${photoPalette.rule}`,
                paddingTop: 18,
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                gap: 20,
              }}
            >
              <div style={{ minWidth: 0 }}>
                {showAuthor && (
                  <div
                    style={{
                      fontFamily: preset.metaFont,
                      fontSize: isWide ? 19 : 21,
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
                      fontSize: isWide ? 15 : 17,
                      color: photoPalette.secondaryText,
                      marginTop: showAuthor ? 4 : 0,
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
                    fontSize: 15,
                    color: photoPalette.secondaryText,
                    flexShrink: 0,
                  }}
                >
                  {formattedDate}
                </span>
              )}
            </div>
          </div>
        </div>
      );
    };

    const renderListFramework = () => {
      const isList = block.type === 'list';
      const fontSize = isList
        ? computeListFontSize(listItems.length, listItems.join(' ').length, ratio)
        : Math.round(computeQuoteFontSize(cleanBody.length, ratio, 'sans') * 0.88);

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
            padding: `${isWide ? 54 : 74}px ${padX}px`,
            boxSizing: 'border-box',
          }}
        >
          {/* Top header */}
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontFamily: preset.metaFont,
                fontSize: isWide ? 16 : 18,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color: effectiveAccent,
                fontWeight: 600,
              }}
            >
              <span>{publicationLabel}</span>
              <span style={{ color: preset.secondaryTextColor, fontWeight: 400 }}>
                {isList
                  ? `${listItems.length} ${block.ordered ? 'Principles' : 'Notes'}`
                  : formattedDate ?? 'Excerpt'}
              </span>
            </div>

            {showHeading && (
              <h2
                style={{
                  margin: `${isWide ? 16 : 24}px 0 0`,
                  fontFamily: preset.headlineFont,
                  fontSize: isWide ? 42 : isTall ? 54 : 48,
                  fontWeight: 400,
                  lineHeight: 1.08,
                  letterSpacing: '-0.025em',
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
                marginTop: isWide ? 20 : 28,
                opacity: 0.88,
              }}
            />
          </div>

          {/* Structured framework items */}
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              paddingTop: isWide ? 16 : 28,
              paddingBottom: isWide ? 16 : 28,
            }}
          >
            {isList ? (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {listItems.slice(0, 6).map((item, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: isWide ? 24 : 30,
                      paddingTop: isWide ? 16 : 22,
                      paddingBottom: isWide ? 16 : 22,
                      borderBottom:
                        idx < Math.min(listItems.length, 6) - 1
                          ? `1px solid ${preset.ruleColor}`
                          : 'none',
                    }}
                  >
                    <span
                      className="tabular-nums"
                      style={{
                        fontFamily: preset.headlineFont,
                        fontSize: fontSize * 1.18,
                        lineHeight: 1.05,
                        color: effectiveAccent,
                        minWidth: isWide ? 46 : 54,
                        flexShrink: 0,
                      }}
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div
                      className="editorial-text"
                      style={{
                        fontFamily: preset.bodyFont,
                        fontSize,
                        lineHeight: 1.36,
                        letterSpacing: '-0.01em',
                        color: preset.textColor,
                        flex: 1,
                      }}
                    >
                      <HighlightedText
                        text={item}
                        blockId={block.id}
                        scopeKey={`item-${idx}`}
                        highlights={highlights}
                        isDarkSurface={false}
                        onToggleWord={onToggleWord}
                        interactive={!exportMode}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 30 }}>
                <span
                  className="tabular-nums"
                  style={{
                    fontFamily: preset.headlineFont,
                    fontSize: fontSize * 1.5,
                    lineHeight: 1,
                    color: effectiveAccent,
                    flexShrink: 0,
                  }}
                >
                  01
                </span>
                <p
                  className="editorial-text"
                  style={{
                    margin: 0,
                    fontFamily: preset.bodyFont,
                    fontSize,
                    lineHeight: 1.34,
                    letterSpacing: '-0.015em',
                    color: preset.textColor,
                  }}
                >
                  <HighlightedText
                    text={cleanBody}
                    blockId={block.id}
                    scopeKey="main"
                    highlights={highlights}
                    isDarkSurface={false}
                    onToggleWord={onToggleWord}
                    interactive={!exportMode}
                  />
                </p>
              </div>
            )}
          </div>

          {/* Clean footer */}
          <div
            style={{
              borderTop: `1px solid ${preset.ruleColor}`,
              paddingTop: isWide ? 16 : 22,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontFamily: preset.metaFont,
              fontSize: isWide ? 18 : 20,
              color: preset.secondaryTextColor,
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
