/**
 * ui.ts — every visible string, in both locales.
 *
 * Spanish is neutral formal Chilean: `tú` and impersonal forms, never voseo.
 * Technical names (BigQuery, ClickHouse, EtLT, staging swap) stay in English
 * because that is how they are spoken in the trade.
 *
 * The blog is not translated. Nothing under src/content/blog or the blog
 * pages reads from this file.
 */
import type { Lang } from './config';

export const ui = {
  en: {
    /* ── chrome ─────────────────────────────────────── */
    nav: { cv: 'Home', experience: 'Experience', projects: 'Projects', blog: 'Writing', contact: 'Contact' },
    /** Breadcrumb text. Segments double as URL slugs — see Layout.astro. */
    path: { cv: '~/cv.md', experience: '~/experience.md', projects: '~/projects.md', blog: '~/blog/', contact: '~/contact.yml' },
    lang: {
      label: 'lang:',
      en: 'EN',
      es: 'ES',
      switchTo: 'Read this site in Spanish',
      current: 'Currently reading in English',
      blogOnlyEn: 'The blog is written in English only',
    },
    foot: { copy: '© 2026 Alonso Burón · MIT' },

    /* ── home / cv ──────────────────────────────────── */
    home: {
      title: 'Alonso Burón — Lead Data Engineer in Santiago, Chile',
      ledeRole: 'Lead Data Engineer at',
      ledeAfterLink: ", classically trained composer and FOSS enthusiast. Developing a Fivetran alternative that's",
      ledeCode: '>100x cheaper',
      ledeTail: '.',

      currently: 'Currently',
      currentlySince: 'since 2024',
      k: {
        role: 'Role',
        company: 'Company',
        since: 'Since',
        building: 'Building',
        favoriteRdb: 'Favorite databases',
      },
      v: {
        role: 'Data Engineering Lead',
        building: 'Automations, reliable architecture, and truly fast data pipelines',
        favoriteRdb: 'PostgreSQL for row-based, ClickHouse for columnar',
      },

      projectsTitle: 'Selected projects',
      projectsAll: 'All projects',

      recentWriting: 'Recent writing',
      allWriting: 'All posts',
    },

    /* ── experience ─────────────────────────────────── */
    experience: {
      title: 'Experience — Alonso Burón',
      heading: 'Experience',
      stack: 'Stack',
    },

    /* ── projects ───────────────────────────────────── */
    projects: {
      title: 'Projects — Alonso Burón',
      heading: 'Projects',
      countWork: 'work',
      countFun: 'fun',
      countFoss: 'FOSS',
      countClosed: 'closed',
      filterType: 'Type:',
      filterSource: 'Source:',
      chipAll: 'All',
      chipWork: 'Work',
      chipFun: 'Fun',
      chipFoss: 'FOSS',
      chipClosed: 'Closed',
      sort: 'Sort:',
      sortDesc: 'Newest first',
      sortAsc: 'Oldest first',
      github: 'GitHub',
      live: 'Live',
      screenshots: 'Screenshots',
      badge: { work: 'work', fun: 'fun', foss: 'FOSS', closed: 'closed' },
    },

    /* ── contact ────────────────────────────────────── */
    contact: {
      title: 'Contact — Alonso Burón',
      heading: 'Contact',
      lede: 'The fastest path is email. I read everything; I reply to most things within a week.',
      k: {
        email: 'Email',
        github: 'GitHub',
        linkedin: 'LinkedIn',
        timezone: 'Timezone',
        availability: 'Availability',
      },
      availability: 'Open to consulting (not full-time)',
    },
  },

  es: {
    /* ── chrome ─────────────────────────────────────── */
    nav: { cv: 'Inicio', experience: 'Experiencia', projects: 'Proyectos', blog: 'Blog', contact: 'Contacto' },
    path: { cv: '~/cv.md', experience: '~/experiencia.md', projects: '~/proyectos.md', blog: '~/blog/', contact: '~/contacto.yml' },
    lang: {
      label: 'idioma:',
      en: 'EN',
      es: 'ES',
      switchTo: 'Leer este sitio en inglés',
      current: 'Estás leyendo en español',
      blogOnlyEn: 'El blog está escrito solo en inglés',
    },
    foot: { copy: '© 2026 Alonso Burón · MIT' },

    /* ── inicio / cv ────────────────────────────────── */
    home: {
      title: 'Alonso Burón — Líder de Ingeniería de Datos en Santiago, Chile',
      ledeRole: 'Líder de Ingeniería de Datos en',
      ledeAfterLink: ', compositor de formación clásica y entusiasta del FOSS. Desarrollando una alternativa a Fivetran que es',
      ledeCode: '>100x más barata',
      ledeTail: '.',

      currently: 'Actualmente',
      currentlySince: 'desde 2024',
      k: {
        role: 'Rol',
        company: 'Empresa',
        since: 'Desde',
        building: 'Construyendo',
        favoriteRdb: 'Bases de datos favoritas',
      },
      v: {
        role: 'Líder de Ingeniería de Datos',
        building: 'Automatizaciones, arquitectura confiable y pipelines de datos realmente rápidos',
        favoriteRdb: 'PostgreSQL para filas, ClickHouse para columnas',
      },

      projectsTitle: 'Proyectos destacados',
      projectsAll: 'Todos los proyectos',

      recentWriting: 'Escritos recientes',
      allWriting: 'Todos los artículos',
    },

    /* ── experiencia ────────────────────────────────── */
    experience: {
      title: 'Experiencia — Alonso Burón',
      heading: 'Experiencia',
      stack: 'Stack',
    },

    /* ── proyectos ──────────────────────────────────── */
    projects: {
      title: 'Proyectos — Alonso Burón',
      heading: 'Proyectos',
      countWork: 'trabajo',
      countFun: 'personal',
      countFoss: 'FOSS',
      countClosed: 'cerrado',
      filterType: 'Tipo:',
      filterSource: 'Fuente:',
      chipAll: 'Todos',
      chipWork: 'Trabajo',
      chipFun: 'Personal',
      chipFoss: 'FOSS',
      chipClosed: 'Cerrado',
      sort: 'Orden:',
      sortDesc: 'Más recientes',
      sortAsc: 'Más antiguos',
      github: 'GitHub',
      live: 'En vivo',
      screenshots: 'Capturas',
      badge: { work: 'trabajo', fun: 'personal', foss: 'FOSS', closed: 'cerrado' },
    },

    /* ── contacto ───────────────────────────────────── */
    contact: {
      title: 'Contacto — Alonso Burón',
      heading: 'Contacto',
      lede: 'La vía más rápida es el correo electrónico. Leo todo y respondo la mayoría en menos de una semana.',
      k: {
        email: 'Correo',
        github: 'GitHub',
        linkedin: 'LinkedIn',
        timezone: 'Zona horaria',
        availability: 'Disponibilidad',
      },
      availability: 'Abierto a consultorías (no a jornada completa)',
    },
  },
} as const;

/** Typed accessor for the dictionary of one locale. */
export function useUi(lang: Lang) {
  return ui[lang];
}

/** Meta description per locale. Feeds <meta name="description"> and og. */
export const metaDescription: Record<Lang, string> = {
  en: 'Alonso Burón is a Lead Data Engineer in Santiago, Chile — architect of Warp, an EtLT platform that replaces Fivetran at >100x lower cost, and a builder of reliable data platforms and agentic systems with MCP servers, Agent Skills and multi-agent orchestration. He writes about what stays hard now that AI writes pipeline code.',
  es: 'Alonso Burón es Líder de Ingeniería de Datos en Santiago, Chile. Es el arquitecto de Warp, una plataforma EtLT que reemplaza a Fivetran a >100x menos costo, y construye plataformas de datos confiables y sistemas agénticos con servidores MCP, Agent Skills y orquestación multi-agente. Escribe sobre lo que sigue siendo difícil ahora que la IA escribe el código de los pipelines.',
};
