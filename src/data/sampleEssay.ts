import sampleCoverUrl from '../assets/sample-cover.jpg?inline';
import type { ImportedEssay, WordHighlightMap } from '../types/folio';

export const SAMPLE_ESSAY: ImportedEssay = {
  sourceUrl: 'https://commonplace.example/p/on-building-slow-software',
  sourceType: 'sample',
  title: 'Notes on Building Things That Hold Up',
  subtitle: 'Why calm tools, generous margins, and honest typography outlast every trend cycle.',
  publication: 'Commonplace Dispatch',
  author: 'Hannah Lindqvist',
  authorHandle: '@hlindqvist',
  publishedAt: '2026-11-14T14:00:00Z',
  audience: 'everyone',
  accentColor: '#A34A32',
  coverImage: sampleCoverUrl,
  coverImagePalette: {
    vibrant: '#B5835A',
    darkVibrant: '#5C3D28',
    lightVibrant: '#DFC9B0',
    muted: '#8D7F6E',
    darkMuted: '#2C2620',
    lightMuted: '#E7DED0',
    primary: '#B5835A',
  },
  blocks: [
    {
      id: 'sample-q1',
      type: 'quote',
      label: 'Pull Quote',
      text: 'The best software feels less like a cockpit and more like a well-lit room with a single good chair and a quiet table.',
    },
    {
      id: 'sample-p1',
      type: 'paragraph',
      label: 'Opening',
      text: 'When you strip away the urgency of growth dashboards, most creative tools share one stubborn problem: they shout louder than the work sitting inside them. Writers do not need confetti. They need daylight, paper grain, and edges that know when to disappear.',
    },
    {
      id: 'sample-l1',
      type: 'list',
      label: 'Framework · 4 items',
      ordered: true,
      text: 'Four tests before shipping any creative tool:',
      items: [
        'Does it let the author keep their exact words without meddling?',
        'Can a first-time reader understand the output in under two seconds?',
        'Would you still respect the typography five years from now?',
        'Did you remove every control that exists only to impress other builders?',
      ],
    },
    {
      id: 'sample-p2',
      type: 'paragraph',
      label: 'Paragraph 2',
      text: 'Taste is rarely the act of inventing a new ornament. It is the quieter discipline of choosing one serif with real bones, giving it room to breathe, and resisting the urge to fill the corners just because space feels scary.',
    },
    {
      id: 'sample-q2',
      type: 'quote',
      label: 'Pull Quote 2',
      text: 'Constraints do not flatten voice; they give ordinary sentences a frame sturdy enough to travel.',
    },
    {
      id: 'sample-l2',
      type: 'list',
      label: 'Checklist · 3 items',
      ordered: false,
      text: 'What print designers knew long before social feeds:',
      items: [
        'Hang opening quotation marks so the left column stays razor straight.',
        'Catch orphan words before they strand themselves on the final line.',
        'Match ink warmth to the paper tone instead of defaulting to pure black on pure white.',
      ],
    },
  ],
};

/** Pre-applied subtle highlight on 'a well-lit room' so users see click-to-highlight immediately. */
export const SAMPLE_INITIAL_HIGHLIGHTS: WordHighlightMap = {
  'sample-q1::main::11': 'ochre',
  'sample-q1::main::12': 'ochre',
  'sample-q1::main::13': 'ochre',
};
