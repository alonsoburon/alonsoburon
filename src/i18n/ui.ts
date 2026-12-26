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
    foot: { copy: '© 2026 Alonso Burón | MIT' },

    /* ── home / cv ──────────────────────────────────── */
    home: {
      title: 'Alonso Burón - Lead Data Engineer in Santiago, Chile',
      p1BeforeLink: 'Data Engineering Lead at',
      p1AfterLink:
        ' in Santiago, Chile. I built the data engineering team (3 engineers) and architect Warp, our in-house replacement for Fivetran.',
      p2: 'Warp serves 500+ companies across 150+ enterprise systems (SBO, S4/H, ECC, Softland, Odoo, QAD, Dynamics 365), processing >130 TB and >2B rows daily on ClickHouse and BigQuery at >100x lower cost.',
      p3: 'Classically trained composer turned data & systems engineer. Outside of work I build open-source tools in Rust, Go, Python, and Kotlin.',
      cvPdf: 'CV (PDF)',
      contactLink: 'Contact',

      bookHeading: 'Book: Battle-Tested Data Pipelines',
      bookDesc:
        'A free book of patterns for moving data between systems, in batch and in realtime, and having it arrive correct. Written for people and for AI agents: every pattern is a web page and a markdown file. Covers full replace, incremental extraction, load strategies, types and timezones, failure recovery, and cost control.',
      bookRead: 'Read online',
      bookPdf: 'PDF',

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
    foot: { copy: '© 2026 Alonso Burón | MIT' },

    /* ── inicio / cv ────────────────────────────────── */
    home: {
      title: 'Alonso Burón - Líder de Ingeniería de Datos en Santiago, Chile',
      p1BeforeLink: 'Líder de Ingeniería de Datos en',
      p1AfterLink:
        ', en Santiago, Chile. Armé el equipo de ingeniería de datos (3 ingenieros) y soy el arquitecto de Warp, nuestro reemplazo interno de Fivetran.',
      p2: 'Warp atiende a más de 500 empresas sobre 150+ sistemas (SBO, S4/H, ECC, Softland, Odoo, QAD, Dynamics 365), procesando >130 TB y >2.000M de filas diarias en ClickHouse y BigQuery a un costo >100x menor.',
      p3: 'Compositor clásico convertido en ingeniero de datos y sistemas. Fuera del trabajo construyo herramientas open-source en Rust, Go, Python y Kotlin.',
      cvPdf: 'CV (PDF)',
      contactLink: 'Contacto',

      bookHeading: 'Libro: Battle-Tested Data Pipelines (EN)',
      bookDesc:
        'Un libro gratuito de patrones para mover datos entre sistemas, en batch y en tiempo real, y que lleguen correctos. Escrito para personas y para agentes de IA: cada patrón es una página web y un archivo markdown. Cubre full replace, extracción incremental, estrategias de carga, tipos y zonas horarias, recuperación ante fallas y control de costos.',
      bookRead: 'Leer online',
      bookPdf: 'PDF',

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
