/**
 * book.ts - what every page and endpoint says about the book.
 *
 * The chapters in src/content/book, the diagrams in public/book and the PDF
 * are generated from the manuscript by _scripts/export_md.py in the book's
 * repository. Do not edit them here.
 */
import type { CollectionEntry } from 'astro:content';
import { SITE, identity } from './profile';

export const BOOK_TITLE = 'Battle-Tested Data Pipelines';
export const BOOK_SUBTITLE = 'Patterns for moving data between systems, in batch and in realtime';
export const BOOK_PDF = '/battle-tested-data-pipelines.pdf';
export const BOOK_REPO = 'https://github.com/alonsoburon/libro_el';
export const BOOK_LICENSE = 'Free under CC BY 4.0; code examples are CC0.';

type Chapter = CollectionEntry<'book'>;

/** "2.3 Staging Swap", or just the title in the front and back matter. */
export function chapterTitle(chapter: Chapter): string {
  const { number, title } = chapter.data;
  return number ? `${number} ${title}` : title;
}

/** Standalone markdown of a chapter: attribution on top, and links that work outside the site. */
export function chapterMarkdown(chapter: Chapter): string {
  const body = chapter.body
    .replace(/\]\(\/book\/([\w-]+\.svg)\)/g, `](${SITE}/book/$1)`)
    .replace(/\]\(\/book\/([\w-]+)(#[\w-]+)?\)/g, (_, slug, hash = '') => `](${SITE}/book/${slug}.md${hash})`);
  return [
    `# ${chapterTitle(chapter)}`,
    '',
    `- Book: ${BOOK_TITLE} (${chapter.data.partTitle})`,
    `- Author: ${identity.name}`,
    `- Canonical URL: ${SITE}/book/${chapter.slug}`,
    ...(chapter.data.description ? [`- Summary: ${chapter.data.description}`] : []),
    `- License: ${BOOK_LICENSE}`,
    '',
    '---',
    '',
    body.trim(),
    '',
  ].join('\n');
}
