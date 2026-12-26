import { defineCollection, z } from 'astro:content';

const blog = defineCollection({
  type: 'content',
  schema: z.object({
    title: z.string(),
    date: z.string(),
    tags: z.array(z.string()).optional(),
    description: z.string().optional(),
  }),
});

const book = defineCollection({
  type: 'content',
  schema: z.object({
    title: z.string(),
    part: z.string(),
    partTitle: z.string(),
    order: z.number(),
    /** "2.3" as printed in the book; absent in the front and back matter. */
    number: z.string().optional(),
    description: z.string().optional(),
  }),
});

export const collections = {
  blog,
  book,
};
