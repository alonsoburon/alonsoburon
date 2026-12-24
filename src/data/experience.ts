/**
 * experience.ts - work history and stack, in both locales.
 *
 * Source of truth for the /experience page. The same facts appear on the
 * one-page CV (cv.typ) and in the machine-readable layer; keep them in sync.
 */

export interface ExperienceRole {
  title: string;
  titleEs: string;
  org: string;
  orgUrl?: string;
  dates: string;
  datesEs: string;
  bullets: string[];
  bulletsEs: string[];
  /** Kept in the data but hidden from the site (e.g. not ready to announce). */
  hidden?: boolean;
}

export const roles: ExperienceRole[] = [
  {
    title: 'Data Engineering Lead',
    titleEs: 'Líder de Ingeniería de Datos',
    org: 'Datawalt',
    orgUrl: 'https://datawalt.cl',
    dates: 'May 2025 - Present',
    datesEs: 'May 2025 - Presente',
    bullets: [
      'Built Datawalt\'s first data engineering team from scratch (3 engineers), owning platform architecture, reliability, and connector engineering.',
      'Architect and own Warp, an in-house EtLT platform serving 500+ companies across 150+ enterprise sources (SAP BO, S4/H, ECC, Softland, Odoo, QAD, Dynamics 365) - replacing Fivetran at >100x lower cost while processing >130 TB and >2B rows daily across ClickHouse and BigQuery (~160,000 tables, ~740k queries/day).',
      'Engineered production pipeline reliability patterns (idempotent loads, atomic staging swaps, health tables, tiered freshness, safe backfills), bidirectional ERP connectors, per-client GCP/Kubernetes isolation, and CI/CD on self-hosted GitHub Actions runners.',
      'Designed internal MCP servers and agentic workflows connecting LLMs to production data, operational tooling, and automated SLA monitoring.',
    ],
    bulletsEs: [
      'Armé desde cero el primer equipo de ingeniería de datos de Datawalt (3 ingenieros), liderando arquitectura de plataforma, confiabilidad y desarrollo de conectores.',
      'Arquitecto y responsable de Warp, plataforma EtLT interna que atiende a más de 500 empresas sobre 150+ fuentes empresariales (SAP BO, S4/H, ECC, Softland, Odoo, QAD, Dynamics 365) - reemplazando a Fivetran a un costo >100x menor mientras procesa >130 TB y >2.000M de filas diarias en ClickHouse y BigQuery (~160.000 tablas, ~740 mil consultas/día).',
      'Diseñé los patrones de confiabilidad de Warp (cargas idempotentes, staging swaps atómicos, tablas de salud, frescura por niveles y backfills seguros), conectores bidireccionales de ERP, aislamiento por cliente en GCP/Kubernetes y CI/CD con self-hosted runners.',
      'Construí servidores MCP internos y flujos agénticos que conectan LLMs con datos en producción, herramientas operacionales y monitoreo automático de SLAs.',
    ],
  },
  {
    title: 'BI Developer & Data Engineer',
    titleEs: 'Desarrollador BI e Ingeniero de Datos',
    org: 'Datawalt',
    orgUrl: 'https://datawalt.cl',
    dates: 'May 2024 - May 2025',
    datesEs: 'May 2024 - May 2025',
    bullets: [
      'Built dozens of star schemas and Power BI semantic models integrating ERP, CRM, HR, and sell-out data for mining, finance, and operations clients (Bagó, Enaex, Janssen, Canontex).',
      'Created parametrized Power BI / DAX financial templates for SAP B1 and a unified multi-client HR star schema (Talana, GeoVictoria, Buk), plus custom visuals in Deneb (Vega).',
      'Cut BigQuery spend via INFORMATION_SCHEMA query auditing, partitioning, and materialized staging layers.',
    ],
    bulletsEs: [
      'Construí decenas de esquemas estrella y modelos semánticos en Power BI integrando ERP, CRM, RRHH y sell-out para clientes de minería, finanzas y operaciones (Bagó, Enaex, Janssen, Canontex).',
      'Creé plantillas financieras parametrizadas de Power BI / DAX para SAP B1 y un modelo estrella unificado multi-cliente de RRHH (Talana, GeoVictoria, Buk), además de visualizaciones a medida en Deneb (Vega).',
      'Reduje costos en BigQuery mediante auditoría de consultas sobre INFORMATION_SCHEMA, particionamiento y capas de staging materializadas.',
    ],
  },
  {
    title: 'Founder & Consultant',
    titleEs: 'Fundador y Consultor',
    org: 'Tucunar (independent)',
    dates: '2026 - Present',
    datesEs: '2026 - Presente',
    hidden: true,
    bullets: [
      'Run a technology-services practice end to end: client discovery, scoping and statements of work, then delivery of data, infrastructure and AI work for SMEs and mining clients.',
    ],
    bulletsEs: [
      'Dirijo una práctica de servicios tecnológicos de punta a punta: discovery con el cliente, alcance y SOW, y luego entrega de proyectos de datos, infraestructura e IA para PYMEs y clientes mineros.',
    ],
  },
];

export interface StackRow {
  key: string;
  keyEs: string;
  items: string;
}

export const stackRows: StackRow[] = [
  {
    key: 'warehouses',
    keyEs: 'warehouses',
    items: 'BigQuery · ClickHouse · DuckDB · Snowflake · SAP HANA · Apache Iceberg · Delta',
  },
  {
    key: 'orchestration',
    keyEs: 'orquestación',
    items: 'Custom (self-built) · Dagster · Prefect · dbt · dlt · Kafka',
  },
  {
    key: 'languages',
    keyEs: 'lenguajes',
    items: 'Python · Go · Rust · SQL · TypeScript · Kotlin',
  },
  {
    key: 'infra',
    keyEs: 'infra',
    items: 'GCP · Kubernetes · Docker · GitHub Actions · CI/CD · Linux · Tailscale',
  },
  {
    key: 'ai / agents',
    keyEs: 'ia / agentes',
    items: 'Claude Code · Agent Skills · MCP · Multi-agent orchestration · Claude Agent SDK (ACP) · LLMOps/observability',
  },
  {
    key: 'bi',
    keyEs: 'bi',
    items: 'Power BI · DAX · Deneb (Vega) · Plotly · D3.js',
  },
];
