// @ts-check
import { defineConfig } from 'astro/config';

/**
 * Markdown tables are mono-spaced and often wider than a phone viewport.
 * Wrapping each one in a focusable scroll container keeps the table's own
 * column layout intact while confining the overflow to that box, instead of
 * letting it push the whole page sideways.
 */
function rehypeTableScroll() {
  return (tree) => {
    const walk = (node) => {
      if (!node.children) return;
      node.children.forEach((child, i) => {
        if (child.type === 'element' && child.tagName === 'table') {
          // .table-wrap is the positioning context for the "more to the
          // right" fade; .table-scroll is the scroll port itself.
          node.children[i] = {
            type: 'element',
            tagName: 'div',
            properties: { className: ['table-wrap'] },
            children: [
              {
                type: 'element',
                tagName: 'div',
                properties: {
                  className: ['table-scroll'],
                  role: 'region',
                  tabIndex: 0,
                  'aria-label': 'Table — scroll horizontally to see all columns',
                },
                children: [child],
              },
            ],
          };
        } else {
          walk(child);
        }
      });
    };
    walk(tree);
  };
}

const ALERTS = {
  TIP: ['tip', 'Tip'],
  WARNING: ['warning', 'Watch out'],
  CAUTION: ['caution', "Don't"],
  NOTE: ['note', 'Note'],
};

/**
 * GitHub alerts (`> [!TIP]`) become .alert blocks, with the labels the PDF of
 * the book uses. "From production: ..." is the book's war-story callout, which
 * has no GitHub equivalent and stays a plain blockquote in the markdown.
 */
function remarkAlerts() {
  const textOf = (node) => node.value ?? (node.children ?? []).map(textOf).join('');
  return (tree) => {
    const walk = (node) => {
      for (const child of node.children ?? []) {
        if (child.type === 'blockquote') toAlert(child);
        walk(child);
      }
    };
    const toAlert = (quote) => {
      const head = quote.children[0];
      if (head?.type !== 'paragraph') return;
      const first = head.children[0];
      let kind, label;
      const marker = first.type === 'text' && first.value.match(/^\[!(\w+)\]\s*/);
      if (marker && ALERTS[marker[1]]) {
        [kind, label] = ALERTS[marker[1]];
        first.value = first.value.slice(marker[0].length);
      } else if (first.type === 'strong' && textOf(first).startsWith('From production: ')) {
        [kind, label] = ['story', 'From production'];
        first.children[0].value = first.children[0].value.replace('From production: ', '');
      } else {
        return;
      }
      quote.data = { hProperties: { className: ['alert', `alert-${kind}`] } };
      head.data = { hProperties: { className: ['alert-title'] } };
      head.children.unshift(
        { type: 'emphasis', data: { hName: 'span', hProperties: { className: ['alert-label'] } }, children: [{ type: 'text', value: label }] },
        { type: 'text', value: ' ' }
      );
    };
    walk(tree);
  };
}

/**
 * The book writes `--` on purpose (it is a SQL comment); undo smartypants' em
 * dashes there. The span keeps a line from breaking between the two hyphens.
 */
function remarkBookDashes() {
  const dashes = () => ({
    type: 'emphasis',
    data: { hName: 'span', hProperties: { className: ['nowrap'] } },
    children: [{ type: 'text', value: '--' }],
  });
  return (tree, file) => {
    if (!String(file.path).includes('/content/book/')) return;
    const walk = (node) => {
      if (!node.children) return;
      node.children.forEach(walk);
      node.children = node.children.flatMap((child) =>
        child.type === 'text' && child.value.includes('—')
          ? child.value.split('—').flatMap((value, i) => [...(i ? [dashes()] : []), { type: 'text', value }])
          : [child]
      );
    };
    walk(tree);
  };
}

/** Diagrams link to their own file: on a phone the labels are too small to read inline. */
function rehypeDiagramLinks() {
  return (tree) => {
    const walk = (node) => {
      node.children?.forEach((child, i) => {
        if (child.tagName === 'img' && String(child.properties.src).startsWith('/book/')) {
          child.properties.loading = 'lazy';
          node.children[i] = {
            type: 'element',
            tagName: 'a',
            properties: { className: ['diagram'], href: child.properties.src },
            children: [child],
          };
        } else {
          walk(child);
        }
      });
    };
    walk(tree);
  };
}

/** The appendix became Part IX when Part VIII was added; its old URLs keep working. */
const APPENDIX_REDIRECTS = Object.fromEntries(
  [
    'sql-dialect-reference',
    'decision-flowchart',
    'glossary',
    'domain-model',
    'orchestrators',
    'extractors-and-loaders',
    'destinations',
  ].map((name, i) => [`/book/080${i + 1}-${name}`, `/book/090${i + 1}-${name}`])
);

// https://astro.build/config
export default defineConfig({
  site: 'https://alonsoburon.cl',
  base: '/',
  /**
   * English sits at the root; Spanish lives under /es/ as real prerendered
   * pages. No fallback is configured on purpose: the blog exists only in
   * English and must not be duplicated under /es/.
   */
  i18n: {
    locales: ['en', 'es'],
    defaultLocale: 'en',
    routing: {
      prefixDefaultLocale: false,
      redirectToDefaultLocale: false,
    },
  },
  redirects: {
    ...APPENDIX_REDIRECTS,
    '/ecl-patterns.pdf': '/battle-tested-data-pipelines.pdf',
  },
  markdown: {
    shikiConfig: {
      theme: 'gruvbox-dark-hard',
      wrap: true,
    },
    remarkPlugins: [remarkAlerts, remarkBookDashes],
    rehypePlugins: [rehypeTableScroll, rehypeDiagramLinks],
  },
});
