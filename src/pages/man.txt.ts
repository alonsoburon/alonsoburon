import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { identity, SITE } from '../data/profile';
import { roles, stackRows } from '../data/experience';
import { projects } from '../data/projects';

function wrap(text: string, width = 66, indent = '       '): string {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > width) {
      lines.push(indent + line.trim());
      line = w;
    } else {
      line = (line + ' ' + w).trim();
    }
  }
  if (line) lines.push(indent + line);
  return lines.join('\n');
}

export const GET: APIRoute = async () => {
  const posts = (await getCollection('blog')).sort(
    (a, b) => new Date(b.data.date).getTime() - new Date(a.data.date).getTime()
  );

  const visibleRoles = roles.filter((r) => !r.hidden);
  const featured = projects.filter((p) => p.featured && !p.hidden);

  const out = [
    'ALONSO(1)                 User Commands                 ALONSO(1)',
    '',
    'NAME',
    `       alonso - ${identity.jobTitle} at ${identity.worksFor} (${identity.city}, ${identity.country})`,
    '',
    'SYNOPSIS',
    '       curl https://alonsoburon.cl/man.txt',
    '       mail alonso.buron@proton.me',
    '',
    'DESCRIPTION',
    wrap(
      'Data Engineering Lead at Datawalt in Santiago, Chile. Built the 3-person data engineering team and architects Warp, an in-house EtLT platform serving 500+ companies across 150+ enterprise systems (SBO, S4/H, ECC, Softland, Odoo, QAD, Dynamics 365), replacing Fivetran while processing >130 TB and >2 billion rows daily across ClickHouse and BigQuery at >100x lower cost.'
    ),
    '',
    wrap(
      'Classically trained composer (PUC Chile) turned systems & data engineer. Author of Battle-Tested Data Pipelines, a free book of patterns for moving data between systems (alonsoburon.cl/book). Ships open-source systems in Rust, Go, Python and Kotlin: Tachylite (Rust Obsidian replacement), a 1,800-tag mining/industrial SCADA simulator (Modbus/OPC UA/MQTT/MCP), Duct (Go + DuckDB/DuckLake), MCP servers and multi-agent harnesses.'
    ),
    '',
    'EXPERIENCE',
    ...visibleRoles.flatMap((r) => [
      `       ${r.title} - ${r.org} (${r.dates})`,
      ...r.bullets.map((b) => wrap(`* ${b}`, 64, '         ')),
      '',
    ]),
    'SELECTED PROJECTS',
    ...featured.flatMap((p) => [
      `       ${p.title} (${p.period})`,
      wrap(p.description, 64, '         '),
      ...(p.githubUrl ? [`         ${p.githubUrl}`] : []),
      '',
    ]),
    'STACK',
    ...stackRows.map((s) => wrap(`${s.key}: ${s.items}`, 66, '       ')),
    '',
    'WRITING (latest)',
    ...posts.slice(0, 6).map((p) => `       ${p.data.date}  ${p.data.title}\n                 ${SITE}/blog/${p.slug}`),
    '',
    'AVAILABILITY',
    `       ${identity.availability}`,
    `       Timezone: UTC${identity.timezone}`,
    '',
    'SEE ALSO',
    `       ${SITE}`,
    `       ${SITE}/cv.pdf`,
    `       ${SITE}/llms.txt`,
    `       ${SITE}/rss.xml`,
    '       https://github.com/alonsoburon',
    '       https://linkedin.com/in/alonsoburon',
    '',
    'Alonso Burón                  2026                      ALONSO(1)',
    '',
  ].join('\n');

  return new Response(out, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
};
