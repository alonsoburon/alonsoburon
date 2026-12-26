import type { APIRoute, GetStaticPaths } from 'astro';
import { getCollection, type CollectionEntry } from 'astro:content';
import { chapterMarkdown } from '../../data/book';

/** /book/<slug>.md - raw markdown mirror of each chapter, like /blog/<slug>.md. */
export const getStaticPaths: GetStaticPaths = async () => {
  const chapters = await getCollection('book');
  return chapters.map((chapter) => ({ params: { slug: chapter.slug }, props: { chapter } }));
};

export const GET: APIRoute = ({ props }) =>
  new Response(chapterMarkdown((props as { chapter: CollectionEntry<'book'> }).chapter), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
