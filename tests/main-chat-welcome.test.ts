import { describe, test, expect } from 'bun:test';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  chipLayoutOf,
  findOpeningViolations,
  type OpeningViolation,
} from '../scripts/lib/openings.js';

/**
 * Phrase-book of the main chat (main_chat/welcome.json) — interface strings:
 * the newcomer welcome and 69 quick-reply chips (first person, at most 3 lines
 * per chip). Translated with the `ui` prompt family (see
 * scripts/lib/prompt-kind.ts). The test guards:
 * - the key structure (RU is the reference, other languages repeat it exactly);
 * - the owner's rule «different openings» (one definition in
 *   scripts/lib/openings.ts): the first word of a chip does not repeat inside
 *   a group, nor between a goal's «other» chip and the shared «explore» chip;
 *   no chip starts with a first-person pronoun;
 * - the name placeholder `**{name}**` (if broken, the welcome screen types the
 *   raw text instead of the name);
 * - untranslated chips (a copy of the RU text) and runaway length
 *   (limit 1.6 × RU length + 10 — a chip must fit 3 lines).
 */

const ROOT = join(import.meta.dir, '..');
const WELCOME_REL = ['main_chat', 'welcome.json'];

/** Languages that have the phrase-book file (now ru; after the translation — all 19). */
function availableLangs(): string[] {
  const i18nDir = join(ROOT, 'src', 'i18n');
  return readdirSync(i18nDir).filter((lang) =>
    existsSync(join(i18nDir, lang, ...WELCOME_REL)),
  );
}

const WELCOME_KEYS = ['greeting', 'greetingNamed', 'intro', 'lead', 'cardsLead', 'outro', 'question', 'tiles'];
const TILE_KEYS = ['memory', 'personal', 'summary', 'model'];
const TILE_LEAF_KEYS = ['title', 'text'];
const QUICK_REPLY_KEYS = ['fallback', 'goals'];
const FALLBACK_KEYS = ['vent', 'insight', 'techniques', 'explore'];
const GOAL_KEYS = ['vent', 'insight', 'techniques', 'track', 'explore'];
const PROBLEM_KEYS = [
  'anxiety', 'panic', 'burnout', 'partner', 'depression', 'family', 'sleep',
  'loneliness', 'selfesteem', 'grief', 'anger', 'procrastination', 'other',
];

/** Flat list of leaf paths ("welcome/tiles/memory/title"). */
function leafPaths(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object') return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
    leafPaths(v, prefix ? `${prefix}/${k}` : k),
  );
}

function leaves(value: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of leafPaths(value)) {
    const parts = p.split('/');
    let cur: unknown = value;
    for (const part of parts) cur = (cur as Record<string, unknown>)[part]!;
    out[p] = cur as string;
  }
  return out;
}

/** First word of a chip: lower case, punctuation stripped. */
function firstWord(chip: string): string {
  return chip.trim().toLowerCase().replace(/^[^\p{L}\p{N}]+/u, '').split(/[\s.,!?;:—–-]/)[0] ?? '';
}

/** Readable line for one violation: the group, the chip, the twin chip and the opening. */
function describeViolation(v: OpeningViolation, lang: string): string {
  const leaf = v.leaf.split('/').pop()!;
  const groupPath = v.leaf.slice('quickReplies/'.length, v.leaf.lastIndexOf('/'));
  const goal = groupPath.startsWith('goals/') ? groupPath.slice('goals/'.length) : undefined;
  const where = goal !== undefined ? `в цели ${goal}` : `в группе ${groupPath}`;
  const cross = v.leaf.endsWith('/other') && v.others[0]?.leaf === 'quickReplies/fallback/explore';
  if (cross) {
    return `${lang}: реплика «Другое» цели ${goal} начинается так же, как общая реплика «Посмотреть» («${v.opening}»)`;
  }
  if (v.reason === 'pronoun') {
    return `${lang}: ${where} реплика ${leaf} начинается с «я» («${v.opening}»)`;
  }
  const twin = v.others[0]?.leaf.split('/').pop() ?? '?';
  return `${lang}: ${where} реплика ${leaf} начинается так же, как ${twin} («${v.opening}»)`;
}

/** Structure as a reference: the sorted set of leaf paths. */
function structurePaths(json: unknown): string[] {
  return leafPaths(json).sort();
}

describe('разговорник главного чата (welcome.json)', () => {
  const langs = availableLangs();

  test('RU-файл существует', () => {
    expect(langs).toContain('ru');
  });

  const ru: any = JSON.parse(readFileSync(join(ROOT, 'src', 'i18n', 'ru', ...WELCOME_REL), 'utf8'));
  const ruLeaves = leaves(ru);
  const ruStructure = structurePaths(ru);

  test('RU: точная структура ключей (без лишних)', () => {
    expect(Object.keys(ru.welcome).sort()).toEqual([...WELCOME_KEYS].sort());
    expect(Object.keys(ru.welcome.tiles).sort()).toEqual([...TILE_KEYS].sort());
    for (const tile of TILE_KEYS) {
      expect(Object.keys(ru.welcome.tiles[tile]).sort()).toEqual([...TILE_LEAF_KEYS].sort());
    }
    expect(Object.keys(ru.quickReplies).sort()).toEqual([...QUICK_REPLY_KEYS].sort());
    expect(Object.keys(ru.quickReplies.fallback).sort()).toEqual([...FALLBACK_KEYS].sort());
    expect(Object.keys(ru.quickReplies.goals).sort()).toEqual([...GOAL_KEYS].sort());
    for (const goal of GOAL_KEYS) {
      expect(Object.keys(ru.quickReplies.goals[goal]).sort()).toEqual([...PROBLEM_KEYS].sort());
    }
    expect(ruStructure.length).toBe(84);
  });

  test('RU: каждый лист — непустая обрезанная строка', () => {
    for (const [p, text] of Object.entries(ruLeaves)) {
      expect(typeof text).toBe('string');
      expect(text.trim().length, `пустой лист ${p}`).toBeGreaterThan(0);
      expect(text, `лист ${p} не обрезан`).toBe(text.trim());
    }
  });

  test('RU: в одной цели нет двух чипов с одинаковым первым словом', () => {
    for (const goal of GOAL_KEYS) {
      const seen = new Map<string, string>();
      for (const [problem, chip] of Object.entries(ru.quickReplies.goals[goal])) {
        const word = firstWord(chip as string);
        const twin = seen.get(word);
        expect(twin, `цель ${goal}: чипы «${twin}» и «${problem}» начинаются с «${word}»`).toBeUndefined();
        seen.set(word, problem);
      }
    }
  });

  test('RU: все тексты листьев различны', () => {
    const seen = new Map<string, string>();
    for (const [p, text] of Object.entries(ruLeaves)) {
      const twin = seen.get(text as string);
      expect(twin, `«${text}» повторяется: ${twin} и ${p}`).toBeUndefined();
      seen.set(text as string, p);
    }
  });

  test('RU: greetingNamed содержит **{name}** ровно один раз', () => {
    const m = (ru.welcome.greetingNamed as string).match(/\*\*\{name\}\*\*/g) ?? [];
    expect(m.length).toBe(1);
  });

  test('каждый язык с файлом повторяет структуру RU и правила интерфейса', () => {
    for (const lang of langs) {
      const json: any = JSON.parse(
        readFileSync(join(ROOT, 'src', 'i18n', lang, ...WELCOME_REL), 'utf8'),
      );
      expect(structurePaths(json), `структура ${lang} отличается от RU`).toEqual(ruStructure);

      const langLeaves = leaves(json);
      for (const [p, text] of Object.entries(langLeaves)) {
        expect(typeof text).toBe('string');
        expect(text.trim().length, `пустой лист ${lang}/${p}`).toBeGreaterThan(0);
      }

      const greetingNamed = json.welcome.greetingNamed as string;
      expect((greetingNamed.match(/\{name\}/g) ?? []).length, `${lang}: {name}`).toBe(1);
      expect((greetingNamed.match(/\*\*/g) ?? []).length, `${lang}: **`).toBe(2);

      if (lang === 'ru') continue;
      // Goal groups and the shared fallback group: the same three checks.
      const chipGroups: Array<[string, Record<string, string>, Record<string, string>]> = [
        ...GOAL_KEYS.map(
          (goal): [string, Record<string, string>, Record<string, string>] => [
            goal,
            json.quickReplies.goals[goal],
            ru.quickReplies.goals[goal],
          ],
        ),
        ['fallback', json.quickReplies.fallback, ru.quickReplies.fallback],
      ];
      for (const [group, chips, ruChips] of chipGroups) {
        const translations = new Set<string>();
        for (const [problem, chip] of Object.entries(chips)) {
          const ruChip = ruChips[problem] as string;
          const translated = chip as string;
          expect(translated, `${lang}: чип ${group}/${problem} не переведён`).not.toBe(ruChip);
          expect(translations.has(translated), `${lang}: в группе ${group} «${problem}» повторяет другой чип`).toBe(false);
          translations.add(translated);
          const limit = 1.6 * ruChip.length + 10;
          expect(
            translated.length <= limit,
            `${lang}: чип ${group}/${problem} длиной ${translated.length} превышает ${Math.ceil(limit)} (не влезет в 3 строки)`,
          ).toBe(true);
        }
      }
    }
  });

  // ja is skipped: no spaces, so the "opening" is the run up to the first
  // punctuation mark, not a word; the duplicates are already caught by the
  // identical-text check above.
  // The rule (one definition) lives in scripts/lib/openings.ts — the same
  // check the targeted repair pass uses.
  test('каждый язык: реплики одной группы начинаются по-разному и не с «я»', () => {
    const layout = chipLayoutOf('main_chat/welcome.json', ruLeaves);
    expect(layout).toBeDefined();
    for (const lang of langs) {
      if (lang === 'ru' || lang === 'ja') continue;
      const json: any = JSON.parse(
        readFileSync(join(ROOT, 'src', 'i18n', lang, ...WELCOME_REL), 'utf8'),
      );
      const violations = findOpeningViolations(layout!, leaves(json), lang);
      expect(
        violations.map((v) => describeViolation(v, lang)),
        `${lang}: нарушения правила разных начал`,
      ).toEqual([]);
    }
  });
});
