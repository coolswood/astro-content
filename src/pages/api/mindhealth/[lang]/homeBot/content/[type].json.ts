// TODO(homebot-day-texts-removal): the goose message texts that were
// hard-wired to visit days 1/2/3/5/7 (`days` in content.json) were removed
// from the client (cognitive_psy, agent/home-bot-day-texts-removal) on
// 2026-12-15 — the day-based logic showed low effectiveness. DELETE LATER —
// this repo only keeps the files alive for app versions before 5.24.1, which
// still download them; since 5.24.1 the app carries every `content/*` and
// `stats/*` template in its own l10n and requests these files only as a
// fallback for an unknown path. Remove when the minimum supported app version
// is 5.24.1 or higher:
//   - `days` in all src/i18n/*/homeBot/content.json (19 languages) — the
//     day texts themselves;
//   - the rest of content.json in the same files (appUpdated, neverUsed,
//     premiumThanks, quote, readArticle, testExpired, header, affirmation):
//     not day-based, but equally an app template since 5.24.1;
//   - all src/i18n/*/homeBot/stats.json and the stats sibling endpoint
//     (src/pages/api/mindhealth/[lang]/homeBot/stats/[type].json.ts);
//   - this endpoint together with its `content/*` MAPPING;
//   - the scopes `content:homeBot/content.json` and `content:homeBot/stats.json`
//     in scripts/translation-state.json.
// NOT part of the removal: quotes.json and affirmation.json — the current app
// and the breathing completion screen still fetch them through
// QUOTE.json.ts / AFFIRMATION.json.ts.

import { getLangStaticPaths } from '@/lib/getLangStaticPaths';
import type { APIRoute } from 'astro';

export const prerender = true;

const CATEGORIES = [
  'days',
  'affirmations',
  'appUpdated',
  'neverUsed',
  'premiumThanks',
  'quote',
  'readArticle',
  'testExpired',
  'header',
] as const;
type Category = (typeof CATEGORIES)[number];

const MAPPING: Record<string, string> = {
  FIRST: 'days.fist',
  THIRD: 'days.third',
  FOURTH: 'days.fourth',
  FIFTH: 'days.fifth',
  EIGHTH: 'days.eighth',
  TENTH: 'days.tenth',
  AFFIRMATION: 'affirmation',
  APP_UPDATED: 'appUpdated',
  NEVER_USED: 'neverUsed',
  PREMIUM_THANKS: 'premiumThanks.content',
  QUOTE: 'quote',
  READ_ARTICLE: 'readArticle',
  TEST_EXPIRED: 'testExpired',
  HEADER: 'header',
};

const URL_TYPES = Object.keys(MAPPING);

export const getStaticPaths = async () => {
  const langPaths = await getLangStaticPaths();
  return langPaths.flatMap(({ params }) =>
    URL_TYPES.map((type) => ({
      params: { lang: params.lang, type },
    })),
  );
};

export const GET: APIRoute = async ({ params }) => {
  const lang = params.lang!;
  const type = params.type!;
  const categoryPath = MAPPING[type];

  if (!categoryPath) {
    throw new Error(`Unknown category: ${type}`);
  }

  try {
    const contentModules = import.meta.glob<{
      default: Record<string, any>;
    }>('@/i18n/*/homeBot/content.json', { eager: true });

    const modulePath = `/src/i18n/${lang}/homeBot/content.json`;
    const module = contentModules[modulePath];

    if (!module) {
      throw new Error(
        `Content translation for language "${lang}" not found at /src/i18n/${lang}/homeBot/content.json`,
      );
    }

    // Resolve dot-notated path
    const data = categoryPath
      .split('.')
      .reduce((obj, key) => obj?.[key], module.default);

    if (data === undefined) {
      throw new Error(
        `Path "${categoryPath}" not found in content.json for language "${lang}"`,
      );
    }

    return new Response(JSON.stringify(data), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error(`Error generating content/${type}.json for ${lang}:`, err);
    throw new Error(
      `Failed to generate content/${type}.json: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }
};
