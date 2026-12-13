// TODO(roadmap-removal): the in-app «Карта развития» (roadmap) screen was
// removed from the client (cognitive_psy, agent/roadmap-removal) on
// 2026-12-13. DELETE LATER — this repo only keeps the leftovers alive so the
// still-deployed server feature keeps working. Remove together with the
// server side (mindhealth-server `routes/sitemap`,
// `locales.GetSitemapTranslations`):
//   - this endpoint (src/pages/api/mindhealth/[lang]/sitemap.json.ts);
//   - all src/i18n/*/sitemap.json (19 languages);
//   - the 8 `roadmap*` keys in src/i18n/{de,pl,pt_br}/app_interface.json;
//   - their 8 entries in scripts/translation-state.json;
//   - the «Карта развития» glossary term in scripts/prompts/pt_br/glossary.json;
//   - review and drop the "sitemap" name references in
//     TRANSLATION_GUIDELINES_{FR,HE,IT}.md and in scripts/prompts/*/glossary.json
//     (they only pin locale names taken from sitemap.json, not the file itself).

import { getLangStaticPaths } from '@/lib/getLangStaticPaths';
import { createTranslationEndpoint } from '@/lib/createTranslationEndpoint';

export const prerender = true;

export const getStaticPaths = getLangStaticPaths;

const sitemapModules = import.meta.glob<{
  default: any;
}>('@/i18n/*/sitemap.json', { eager: true });

export const GET = createTranslationEndpoint(
  'sitemap.json',
  sitemapModules,
  'sitemap.json',
);
