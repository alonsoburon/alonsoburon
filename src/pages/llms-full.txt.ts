import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { SITE, identity, faqEn, faqEs } from '../data/profile';
import { BOOK_LICENSE, BOOK_SUBTITLE, BOOK_TITLE, chapterMarkdown } from '../data/book';

/**
 * llms-full.txt - every article and the whole book, as one plain-text document.
 *
 * Crawlers that fetch a single URL get the entire corpus, with each article
 * attributed by name so a retrieved chunk still carries its author.
 */
export const GET: APIRoute = async () => {
  const posts = (await getCollection('blog')).sort(
    (a, b) => new Date(a.data.date).getTime() - new Date(b.data.date).getTime()
  );

  const out: string[] = [
    `# ${identity.name} - Complete Writing`,
    '',
    identity.definitionEn,
    '',
    identity.definitionEs,
    '',
    `Source: ${SITE} | Author: ${identity.name}, ${identity.jobTitle}, ${identity.city}, ${identity.country} | Contact: ${identity.email}`,
    '',
    '---',
    '',
    '## Quick answers about the author',
    '',
  ];

  for (const qa of [...faqEn, ...faqEs]) {
    out.push(`**${qa.q}**`, '', qa.a, '');
  }

  out.push('---', '', `## Articles (${posts.length}), oldest first`, '');

  for (const post of posts) {
    out.push(
      '---',
      '',
      `## ${post.data.title}`,
      '',
      `- Author: ${identity.name}`,
      `- Published: ${post.data.date}`,
      `- Canonical URL: ${SITE}/blog/${post.slug}`,
      ...(post.data.description ? [`- Summary: ${post.data.description}`] : []),
      ...(post.data.tags?.length ? [`- Tags: ${post.data.tags.join(', ')}`] : []),
      '',
      // Strip the inline presentational spans authored in the markdown so the
      // machine copy is prose, not markup.
      post.body.replace(/<\/?span[^>]*>/g, '').trim(),
      ''
    );
  }

  const chapters = (await getCollection('book')).sort((a, b) => a.data.order - b.data.order);
  out.push('---', '', `## Book: ${BOOK_TITLE} (${chapters.length} chapters)`, '', `${BOOK_SUBTITLE}. ${BOOK_LICENSE}`, '');
  for (const chapter of chapters) out.push('---', '', chapterMarkdown(chapter));

  return new Response(out.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
