/**
 * One definition of the «different openings» rule for the main-chat chips
 * (main_chat/welcome.json): chips of one row are first-person user lines shown
 * as buttons together, so the first word of a chip must not repeat inside its
 * group, nor between a goal's «other» chip and the shared «explore» chip, and
 * no chip may start with a first-person subject pronoun (the Russian originals
 * never do — 46 distinct first words among 69 chips). In the four languages
 * where the subject pronoun cannot be dropped the pronoun is an ordinary
 * opening: one chip of a group may start with it (see PRONOUN_REQUIRED).
 *
 * The same rule is used by the guard test (tests/main-chat-welcome.test.ts)
 * and by the targeted repair pass (opening-repair.ts) — one place, one check.
 */
import type { Leaves } from './tree.js';

/** Apostrophe signs unified to the ASCII quote: ’ (U+2019) and ʼ (U+02BC). */
const APOSTROPHES = /[\u2019\u02bc]/g;

/** Leading/trailing characters that are not letters or digits (quotes, «», ¿…). */
const EDGE_JUNK = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

/** Lower-cased whitespace token `index` of the chip, edge punctuation stripped (empty past the end). */
function tokenAt(chip: string, index: number): string {
  // Edge junk goes BEFORE the split: «— I need help» must not make the dash its first word.
  const normalized = chip.toLowerCase().replace(APOSTROPHES, "'").replace(EDGE_JUNK, '').trim();
  // Punctuation glued to the word ends it («I—honestly» → «i»); the apostrophe of
  // a contraction and the hyphen of a compound stay inside, as do the combining
  // marks of a letter (tr «İçimi», ar «حدّثني»).
  return (normalized.split(/\s+/)[index] ?? '').replace(EDGE_JUNK, '').replace(/[^\p{L}\p{M}\p{N}'-].*/u, '');
}

/**
 * Opening of a chip: its first word — lower case, apostrophes unified
 * (U+2019 and U+02BC become the ASCII quote), wrapping punctuation and quotes
 * stripped, and anything from the first punctuation sign glued to the word
 * («I—honestly…» → i). Empty string for an empty chip. Examples: «I'm …» → i'm;
 * «“Not sure…”» → not; «¿Qué…?» → qué; «"Lass uns…"» → lass.
 *
 * fr with a `lang`: «Je» and every elided «J'…» form are ONE opening («je»):
 * «J'ai …» and «Je veux …» look the same on a button row.
 */
export function openingOf(chip: string, lang = ''): string {
  const first = tokenAt(chip, 0);
  if (lang.toLowerCase() === 'fr' && (first === 'je' || first.startsWith("j'"))) return 'je';
  return first;
}

/**
 * Per-language first-person SINGULAR subject pronoun openings (lower case,
 * apostrophes already unified). fr also matches any opening that starts with
 * j' (j'ai, j'essaye…). Languages not listed → false.
 */
const SUBJECT_PRONOUNS: Record<string, Set<string>> = {
  en: new Set(['i', "i'm", "i'll", "i'd", "i've", 'im', 'me']),
  de: new Set(['ich']),
  nl: new Set(['ik']),
  sv: new Set(['jag']),
  fr: new Set(['je']),
  es: new Set(['yo']),
  it: new Set(['io']),
  pt: new Set(['eu']),
  pt_br: new Set(['eu']),
  pl: new Set(['ja']),
  cs: new Set(['já']),
  uk: new Set(['я']),
  tr: new Set(['ben']),
  id: new Set(['saya', 'aku']),
  he: new Set(['אני']),
  ar: new Set(['أنا', 'انا']),
  ko: new Set(['저는', '제가', '나는', '내가', '난', '전', '저', '제', '나']),
};

/**
 * Languages where a plain first-person statement REQUIRES the subject pronoun
 * (German, French, Dutch, Swedish: dropping «Ich / Je / Ik / Jag» is
 * ungrammatical or reads as a telegram note). There a leading pronoun is not
 * a violation by itself — it is an ordinary opening, so at most ONE chip of a
 * group may start with it; the others front an adverbial, an object or a
 * question word (V2 word order makes that natural). Everywhere else a leading
 * pronoun is always a violation.
 */
export const PRONOUN_REQUIRED = new Set(['de', 'fr', 'nl', 'sv']);

/** Raw check: the opening token is a first-person subject pronoun of `lang` (both lower case). */
function isSubjectPronounOpening(open: string, lang: string): boolean {
  const table = SUBJECT_PRONOUNS[lang];
  if (!table) return false;
  if (table.has(open)) return true;
  // fr: j'ai / j'essaye… — the clitic pronoun before the unified apostrophe.
  return lang === 'fr' && open.startsWith("j'");
}

/**
 * True when the chip starts with a first-person subject pronoun of the
 * language AND that is a violation — never for PRONOUN_REQUIRED languages
 * (see above). No skipping of the pronoun anywhere else: a pronoun opening
 * is a violation, never «the next word counts».
 */
export function startsWithSubjectPronoun(chip: string, lang: string): boolean {
  const language = lang.toLowerCase();
  if (PRONOUN_REQUIRED.has(language)) return false;
  return isSubjectPronounOpening(openingOf(chip), language);
}

/** Layout of the chip field of one content file. */
export interface ChipLayout {
  /** Group id (`quickReplies/goals/vent`, `quickReplies/fallback`) → bare leaf paths in RU key order. */
  groups: Record<string, string[]>;
  /** Pairs the app can show in one row: a goal's «other» chip and the shared «explore» chip. */
  crossPairs: Array<[string, string]>;
}

/** Bare key: drops the leading slash flattenLeaves puts on (both forms are tolerated). */
function bareKey(key: string): string {
  return key.replace(/^\//, '');
}

/**
 * Chip layout of a content file: only `main_chat/welcome.json` has chips —
 * any other file → undefined. Chips are bare leaf paths starting with
 * `quickReplies/`; group id = the path minus its last segment; order = the key
 * order of `ruLeaves`. crossPairs = [goal's `other`, fallback's `explore`] for
 * every goal group present.
 */
export function chipLayoutOf(relPath: string, ruLeaves: Leaves): ChipLayout | undefined {
  const normalized = relPath.replace(/\\/g, '/');
  if (normalized !== 'main_chat/welcome.json') return undefined;

  const groups: Record<string, string[]> = {};
  for (const key of Object.keys(ruLeaves)) {
    const bare = bareKey(key);
    if (!bare.startsWith('quickReplies/')) continue;
    const cut = bare.lastIndexOf('/');
    if (cut < 'quickReplies/'.length) continue; // the quickReplies node itself — not a leaf
    const group = bare.slice(0, cut);
    (groups[group] ??= []).push(bare);
  }
  if (Object.keys(groups).length === 0) return undefined;

  const crossPairs: Array<[string, string]> = [];
  for (const group of Object.keys(groups)) {
    const rest = group.slice('quickReplies/goals/'.length);
    if (group.startsWith('quickReplies/goals/') && rest && !rest.includes('/')) {
      crossPairs.push([`${group}/other`, 'quickReplies/fallback/explore']);
    }
  }
  return { groups, crossPairs };
}

/** One violation of the openings rule. */
export interface OpeningViolation {
  /** Bare leaf path. */
  leaf: string;
  opening: string;
  /** 'duplicate' — the opening is already used by another chip of the same group (or by the cross-pair
   * partner); 'pronoun' — the chip starts with a first-person subject pronoun. */
  reason: 'duplicate' | 'pronoun';
  /** The chips that own that opening now. Empty for 'pronoun'. */
  others: Array<{ leaf: string; text: string }>;
}

/** Current translation of a bare leaf path (translated keys may carry a leading slash). */
function textOf(translated: Leaves, barePath: string): string | undefined {
  const v = translated[`/${barePath}`] ?? translated[barePath];
  return typeof v === 'string' ? v : undefined;
}

/**
 * Violations of the rule in one translated document. Inside a group chips
 * are walked in order and every walked chip's opening is recorded as used, so
 * the violator is always the later chip. Then the cross pairs: a goal's
 * «other» chip and the shared «explore» chip (the only two-group row the app
 * composes) — the goal's chip is the violator there, never the shared
 * fallback chip. ja → always [] (no spaces: the first token is the whole
 * sentence; identical texts are caught by the guard test's other checks).
 */
export function findOpeningViolations(
  layout: ChipLayout,
  translated: Leaves,
  lang: string,
): OpeningViolation[] {
  if (lang.toLowerCase() === 'ja') return [];

  const violations: OpeningViolation[] = [];
  for (const [group, chips] of Object.entries(layout.groups)) {
    const seen = new Map<string, Array<{ leaf: string; text: string }>>();
    for (const leaf of chips) {
      const text = textOf(translated, leaf);
      if (text === undefined) continue;
      const open = openingOf(text, lang);
      if (startsWithSubjectPronoun(text, lang)) {
        violations.push({ leaf, opening: open, reason: 'pronoun', others: [] });
        seen.set(open, [...(seen.get(open) ?? []), { leaf, text }]);
        continue;
      }
      const owners = open ? seen.get(open) : undefined;
      if (owners && owners.length > 0) {
        violations.push({ leaf, opening: open, reason: 'duplicate', others: owners });
      }
      if (open) seen.set(open, [...(owners ?? []), { leaf, text }]);
    }
  }

  for (const [goalLeaf, fallbackLeaf] of layout.crossPairs) {
    const goalText = textOf(translated, goalLeaf);
    const fallbackText = textOf(translated, fallbackLeaf);
    if (goalText === undefined || fallbackText === undefined) continue;
    const open = openingOf(goalText, lang);
    if (open && open === openingOf(fallbackText, lang)) {
      violations.push({
        leaf: goalLeaf,
        opening: open,
        reason: 'duplicate',
        others: [{ leaf: fallbackLeaf, text: fallbackText }],
      });
    }
  }
  return violations;
}
