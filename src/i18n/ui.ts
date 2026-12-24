/**
 * ui.ts - every visible string, in both locales.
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
    nav: { cv: 'Home', experience: 'Experience', projects: 'Projects', blog: 'Writing', book: 'Book', contact: 'Contact' },
    /** Breadcrumb text. Segments double as URL slugs - see Layout.astro. */
    path: { cv: '~/cv.md', experience: '~/experience.md', projects: '~/projects.md', blog: '~/blog/', book: '~/book/', contact: '~/contact.yml' },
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
      title: 'Alonso Burón - Lead Data Engineer in Santiago, Chile',
      introBeforeLink: 'Data Engineering Lead at',
      introAfterLink:
        ' in Santiago, Chile. I built the data engineering team (3 engineers) and architect Warp, our in-house EtLT platform serving 500+ companies across 150+ enterprise systems (SAP BO, S4/H, ECC, Softland, Odoo, QAD, Dynamics 365) - replacing Fivetran while processing >130 TB and >2 billion rows daily across ClickHouse and BigQuery at',
      introCode: '>100x lower cost',
      introEnd: '.',
      bio: 'Classically trained composer turned systems & data engineer. Author of ECL Patterns (72-chapter book on production pipelines). Outside of work I ship open-source systems in Rust, Go, Python and Kotlin - from an Obsidian replacement and a 1,800-tag mining SCADA simulator to MCP servers and multi-agent harnesses. Employed full-time, open to selective consulting.',
      cvPdf: 'CV (PDF)',
      bookLink: 'Free book: ECL Patterns',
      contactLink: 'Contact',

      projectsTitle: 'Selected projects',
      projectsAll: 'All projects',

      selectedWriting: 'Selected writing',
      allWriting: 'All posts',
    },

    /* ── experience ─────────────────────────────────── */
    experience: {
      title: 'Experience - Alonso Burón',
      heading: 'Experience',
      downloadCv: 'Download CV (PDF)',
      stack: 'Stack',
    },

    /* ── projects ───────────────────────────────────── */
    projects: {
      title: 'Projects - Alonso Burón',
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
      title: 'Contact - Alonso Burón',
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
    nav: { cv: 'Inicio', experience: 'Experiencia', projects: 'Proyectos', blog: 'Blog (EN)', book: 'Libro (EN)', contact: 'Contacto' },
    path: { cv: '~/cv.md', experience: '~/experiencia.md', projects: '~/proyectos.md', blog: '~/blog/', book: '~/book/', contact: '~/contacto.yml' },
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
      title: 'Alonso Burón - Líder de Ingeniería de Datos en Santiago, Chile',
      introBeforeLink: 'Líder de Ingeniería de Datos en',
      introAfterLink:
        ', en Santiago, Chile. Armé desde cero el equipo de ingeniería de datos (3 ingenieros) y soy el arquitecto de Warp, nuestra plataforma EtLT interna que atiende a más de 500 empresas sobre 150+ sistemas empresariales (SAP BO, S4/H, ECC, Softland, Odoo, QAD, Dynamics 365), reemplazando a Fivetran mientras procesa más de 130 TB y más de 2.000 millones de filas al día en ClickHouse y BigQuery a un costo',
      introCode: '>100x menor',
      introEnd: '.',
      bio: 'Compositor de formación clásica convertido en ingeniero de datos y sistemas. Autor de ECL Patterns (libro de 72 capítulos sobre pipelines en producción). Fuera del trabajo construyo software open-source en Rust, Go, Python y Kotlin - desde un reemplazo de Obsidian y un simulador SCADA minero de 1.800 tags hasta servidores MCP y sistemas multi-agente. Trabajo tiempo completo y tomo consultorías puntuales.',
      cvPdf: 'CV (PDF)',
      bookLink: 'Libro gratis: ECL Patterns (EN)',
      contactLink: 'Contacto',

      projectsTitle: 'Proyectos destacados',
      projectsAll: 'Todos los proyectos',

      selectedWriting: 'Escritos destacados (EN)',
      allWriting: 'Todos los artículos',
    },

    /* ── experiencia ────────────────────────────────── */
    experience: {
      title: 'Experiencia - Alonso Burón',
      heading: 'Experiencia',
      downloadCv: 'Descargar CV (PDF)',
      stack: 'Stack',
    },

    /* ── proyectos ──────────────────────────────────── */
    projects: {
      title: 'Proyectos - Alonso Burón',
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
      title: 'Contacto - Alonso Burón',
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
  en: 'Alonso Burón is a Lead Data Engineer in Santiago, Chile - architect of Warp, an EtLT platform that replaces Fivetran at >100x lower cost, and a builder of reliable data platforms and agentic systems with MCP servers, Agent Skills and multi-agent orchestration. He writes about what stays hard now that AI writes pipeline code.',
  es: 'Alonso Burón es Líder de Ingeniería de Datos en Santiago, Chile. Es el arquitecto de Warp, una plataforma EtLT que reemplaza a Fivetran a >100x menos costo, y construye plataformas de datos confiables y sistemas agénticos con servidores MCP, Agent Skills y orquestación multi-agente. Escribe sobre lo que sigue siendo difícil ahora que la IA escribe el código de los pipelines.',
};
