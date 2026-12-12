/**
 * Targeted repair pass for the «different openings» rule of the main-chat
 * chips: stages after MAIN do not see the per-chip opening notes and tend to
 * unify openings («I'm …» ×10 in one goal). Like duplicate-repair.ts, a small
 * request repairs ONE violating chip at a time (its Russian original, the
 * required opening, the banned openings and the rejected variants at hand);
 * edits go through the same per-leaf guard as the stages. The rule itself
 * lives in openings.ts — the same definition the guard test checks.
 */
import path from 'path';
import { fileURLToPath } from 'url';
import { applyLeaves, flattenLeaves, type Leaves } from './tree.js';
import {
  buildStagePrompts,
  stageEditRejections,
  type PromptKind,
  type StageClient,
} from './pipeline.js';
import { parseWithRepair } from './json-repair.js';
import { isOrderChip, openingHintFor, openingPatternsFor } from './content-notes.js';
import {
  chipLayoutOf,
  findOpeningViolations,
  openingOf,
  type ChipLayout,
  type OpeningViolation,
} from './openings.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** Attempts per chip: temperatures rise when the model insists on the same opening. */
const ATTEMPT_TEMPERATURES = [0.3, 0.5, 0.7];

/** Addendum of the repair request on top of the MAIN stage prompt (sent to the model). */
const OPENINGS_ADDENDUM = `

ЗАДАЧА (разные начала реплик): поле "data" — путь и русский оригинал ОДНОЙ реплики-кнопки пользователя. Поле "meta" — каким словом должен начинаться её перевод. Поле "style" — как начать фразу первым словом и чем она является (style.rule, style.note). Поле "problem" — что не так с текущим переводом (problem.current); поле "siblings" — остальные реплики той же группы в текущем виде.
Переведи реплику ЗАНОВО так, чтобы:
- это была живая, естественная для языка перевода речь человека — не телеграфный стиль и не приказ помощнику (см. style.note);
- перевод начинался так, как требуют "meta" и "style.rule", а его первое слово не совпадало с первым словом реплик из "siblings" и problem.sameOpeningAs (запрещённые начала — problem.bannedOpenings);
- варианты из problem.rejectedAttempts не повторялись;
- смысл, тон и длина остались как в problem.current (длина в пределах ±30% от оригинала); плейсхолдеры {name} и разметка ** не терялись; вопрос оставался вопросом.
В ответе верни ТОЛЬКО JSON: {"data": {"<тот же путь>": "<новый перевод>"}}. Никаких комментариев.`;

/** Russian prompt text: what the chip IS — a request to the assistant or the person's own words. */
const ORDER_NOTE = 'Русский оригинал — просьба к помощнику: перевод тоже начинается с просьбы (повелительного наклонения).';
const NOT_ORDER_NOTE =
  'Русский оригинал — слова человека о себе или о своём желании, НЕ просьба к помощнику: ' +
  'не превращай её в приказ или инструкцию помощнику («Start today by tracking my anxiety» — неверно).';

/**
 * English openings that turn a person's own line into an order or a telegram
 * note: a bare imperative verb, or «will / shall / should / do» without a
 * first-person subject (a question with «I / we» — «Shall we start today?»,
 * «Do I need to track my anxiety?» — is live speech; «Will you…?» addresses
 * the assistant and stays listed). A «Do …?» that asks about the person's
 * own line («Do panic attacks happen suddenly?») is excused separately, see
 * EN_DO_QUESTION. Gerunds («Starting with…», «Checking…») and subject-less
 * auxiliaries of live speech («Need to…», «Want to…», «Can’t…») are natural
 * and not listed. Applied to chips whose Russian original is NOT a request to
 * the assistant; a question mark does not excuse an order («Tell me how?»).
 */
const EN_ORDER_OR_TELEGRAM =
  /^\W*(start|begin|track|log|try|check|keep|take|make|write|note|watch|notice|learn|practise|practice|use|set|give|show|tell|suggest|help|teach|explain|find|look|read|add|stop|focus|breathe|calm|list|share|say|ask|choose|pick|plan|think|remember|go|come|work|walk|count|open|record|jot|mark)\b|^\W*(will|shall|should|do)\b(?!\s+(?:i|we)\b)/i;

/** Question marks across scripts: ASCII, fullwidth (ja, zh) U+FF1F, Arabic U+061F. */
const QUESTION_MARKS = /[\u003f\uff1f\u061f]/u;

/**
 * English «Do …?» about the person («Do panic attacks happen suddenly?»): the
 * auxiliary of the question, not an order. Excused only when the Russian
 * original is itself a question (the candidate then keeps its question mark —
 * checked above); «Do you…?» addresses the assistant, and «Do it / something…?»
 * is an order with a question mark — both stay listed.
 */
const EN_DO_QUESTION =
  /^\W*do\b(?!\s+(?:you|me|us|it|this|that|them|something|anything|nothing|everything)\b)/i;

/**
 * Content rejections of a repaired chip (before the openings rule): a lost
 * question, or an order/telegram opening where the original is the person's own
 * line. Returns the Russian reason, or null when the candidate passes.
 */
export function repairContentRejection(ru: string, candidate: string, lang: string): string | null {
  if (QUESTION_MARKS.test(ru) && !QUESTION_MARKS.test(candidate)) {
    return 'потерян вопросительный знак';
  }
  if (
    lang.toLowerCase() === 'en' &&
    !isOrderChip(ru) &&
    EN_ORDER_OR_TELEGRAM.test(candidate) &&
    !(QUESTION_MARKS.test(ru) && EN_DO_QUESTION.test(candidate))
  ) {
    return 'читается как приказ помощнику или телеграфная записка (нет подлежащего)';
  }
  return null;
}

export interface OpeningRepairResult {
  before: number;
  fixed: number;
  /** Bare leaf paths of the chips the pass rewrote. */
  repaired: string[];
  failed: string[];
  after: number;
}

export interface OpeningRepairOptions {
  client: StageClient;
  lang: string;
  kind: PromptKind;
  relPath: string;
  ruLeaves: Leaves;
  /** Translated document, MUTATED in place. */
  result: any;
  sourceLocale: string;
}

/** Value of a bare leaf path in a Leaves map whose keys may carry a leading slash. */
function textOf(leaves: Leaves, barePath: string): string | undefined {
  const v = leaves[`/${barePath}`] ?? leaves[barePath];
  return typeof v === 'string' ? v : undefined;
}

/** Group id of a bare leaf path per the layout (undefined when outside groups). */
function groupOfLeaf(layout: ChipLayout, leaf: string): string | undefined {
  for (const [group, chips] of Object.entries(layout.groups)) {
    if (chips.includes(leaf)) return group;
  }
  return undefined;
}

/**
 * Extracts the candidate translation from the model's answer: value at
 * data[leaf], tolerating data["/<leaf>"], a flat { "<leaf>": … } and a flat
 * { "/<leaf>": … }.
 */
function extractCandidate(parsed: any, leaf: string): string | undefined {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
  const containers: any[] = [];
  if (parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)) {
    containers.push(parsed.data);
  }
  containers.push(parsed);
  for (const c of containers) {
    const v = c[leaf] ?? c[`/${leaf}`];
    if (typeof v === 'string') return v;
  }
  return undefined;
}

/** Short human-readable reason a candidate was rejected (goes to the model and the log). */
type Rejection = { text: string; why: string };

/**
 * Repairs one violating chip: up to 3 attempts, each request carries the
 * accumulated rejected variants. Accepted → result mutated, true. All
 * attempts rejected → false (the leaf goes to `failed`).
 */
async function repairLeaf(
  o: OpeningRepairOptions,
  layout: ChipLayout,
  mainPrompt: string,
  v: OpeningViolation,
): Promise<boolean> {
  const flat = flattenLeaves(o.result);
  const current = textOf(flat, v.leaf);
  const ru = textOf(o.ruLeaves, v.leaf);
  const group = groupOfLeaf(layout, v.leaf);
  if (current === undefined || ru === undefined || group === undefined) return false;

  const siblings = layout.groups[group]!
    .filter((leaf) => leaf !== v.leaf)
    .map((leaf) => textOf(flat, leaf))
    .filter((t): t is string => t !== undefined);

  // Banned = every opening present in the group now + the cross-pair partner's
  // opening (others; its chip is not a member of this group).
  const banned = new Set<string>();
  for (const leaf of layout.groups[group]!) {
    const t = textOf(flat, leaf);
    if (t !== undefined) banned.add(openingOf(t, o.lang));
  }
  for (const other of v.others) banned.add(openingOf(other.text, o.lang));

  const rejected: Rejection[] = [];
  let lastWhy = 'ответ не распарсился';
  for (const temperature of ATTEMPT_TEMPERATURES) {
    const raw = await o.client.complete({
      system: mainPrompt + OPENINGS_ADDENDUM,
      user: JSON.stringify({
        sourceLocale: o.sourceLocale,
        targetLocale: o.lang,
        data: { [v.leaf]: ru },
        meta: { [v.leaf]: openingHintFor(ru) },
        style: {
          rule: openingPatternsFor(o.lang) ?? null,
          isOrder: isOrderChip(ru),
          note: isOrderChip(ru) ? ORDER_NOTE : NOT_ORDER_NOTE,
        },
        problem: {
          current,
          startsWithSubjectPronoun: v.reason === 'pronoun',
          sameOpeningAs: v.others.map((other) => ({ text: other.text })),
          bannedOpenings: [...banned],
          rejectedAttempts: rejected,
        },
        siblings: siblings.map((text) => ({ text })),
      }),
      temperature,
      maxTokens: 2048,
      jsonMode: true,
    });

    const parsed = await parseWithRepair<any>(raw).catch(() => undefined);
    const candidate = extractCandidate(parsed, v.leaf);
    if (candidate === undefined || !candidate.trim()) {
      lastWhy = 'в ответе нет перевода реплики';
      rejected.push({ text: typeof candidate === 'string' ? candidate : String(raw).slice(0, 60), why: lastWhy });
      continue;
    }
    if (candidate === current) {
      lastWhy = 'совпадает с текущим переводом';
      rejected.push({ text: candidate, why: lastWhy });
      continue;
    }
    const guard = stageEditRejections(current, candidate);
    if (guard.length > 0) {
      lastWhy = guard.join('; ');
      rejected.push({ text: candidate, why: lastWhy });
      continue;
    }
    if (candidate === ru) {
      lastWhy = 'совпадает с русским оригиналом';
      rejected.push({ text: candidate, why: lastWhy });
      continue;
    }
    const limit = 1.6 * ru.length + 10;
    if (candidate.length > limit) {
      lastWhy = `слишком длинный (${candidate.length} > ${Math.ceil(limit)})`;
      rejected.push({ text: candidate, why: lastWhy });
      continue;
    }
    const content = repairContentRejection(ru, candidate, o.lang);
    if (content !== null) {
      lastWhy = content;
      rejected.push({ text: candidate, why: lastWhy });
      continue;
    }
    // Trial on a copy: the candidate must not keep a violation on THIS leaf
    // nor create one on any other. A duplicate is blamed on the LATER chip, so
    // a candidate that copies a later neighbour's opening passes a check of
    // this leaf alone — and sends the correct neighbour to the repair.
    const trial = { ...flat, [`/${v.leaf}`]: candidate };
    const keyOf = (x: OpeningViolation) => `${x.leaf}|${x.reason}|${x.opening}`;
    const before = findOpeningViolations(layout, flat, o.lang).map(keyOf);
    const still = findOpeningViolations(layout, trial, o.lang).some(
      (x) => x.leaf === v.leaf || !before.includes(keyOf(x)),
    );
    if (still) {
      lastWhy = `начало «${openingOf(candidate, o.lang)}» всё ещё запрещено (местоимение или совпадает с соседями)`;
      rejected.push({ text: candidate, why: lastWhy });
      continue;
    }

    applyLeaves(o.result, { [v.leaf]: candidate });
    console.log(`   🔀 ${v.leaf}: «${openingOf(current, o.lang)}» → «${candidate}»`);
    return true;
  }
  console.log(`   🔀 ${v.leaf}: не удалось — оставлено как есть (${lastWhy})`);
  return false;
}

/**
 * Targeted repair of chip openings: loops until findOpeningViolations has no
 * violation left outside `failed` (each failed leaf is left as is, never
 * retried). Cap — 3 × number of chips + 10 iterations. `before` — violations
 * at the first call, `after` — at the last one. A file without a chip layout
 * returns zeros without any request to the model.
 */
export async function repairOpenings(o: OpeningRepairOptions): Promise<OpeningRepairResult> {
  const layout = chipLayoutOf(o.relPath, o.ruLeaves);
  if (!layout) return { before: 0, fixed: 0, repaired: [], failed: [], after: 0 };

  const chipsTotal = Object.values(layout.groups).reduce((n, chips) => n + chips.length, 0);
  const cap = 3 * chipsTotal + 10;

  const prompts = await buildStagePrompts(o.kind, o.lang.toLowerCase(), {
    glossaryPath: path.join(ROOT, 'scripts', 'prompts', o.lang.toLowerCase(), 'glossary.json'),
  });

  let before: number | null = null;
  let after = 0;
  let fixed = 0;
  const repaired: string[] = [];
  const failed: string[] = [];

  for (let iter = 0; iter < cap; iter++) {
    const violations = findOpeningViolations(layout, flattenLeaves(o.result), o.lang);
    if (before === null) before = violations.length;
    after = violations.length;
    const violation = violations.find((x) => !failed.includes(x.leaf));
    if (!violation) break;
    const ok = await repairLeaf(o, layout, prompts.main, violation);
    if (ok) {
      fixed++;
      repaired.push(violation.leaf);
    } else failed.push(violation.leaf);
  }

  return { before: before ?? 0, fixed, repaired, failed, after };
}
