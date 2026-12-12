import { describe, test, expect } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  contentNotesFor,
  isOrderChip,
  openingHintFor,
  openingPatternsFor,
} from '../scripts/lib/content-notes.js';
import { PRONOUN_REQUIRED } from '../scripts/lib/openings.js';

/**
 * Per-leaf notes for the main chat phrase-book: the chip note (distinct
 * openings inside a quickReplies group, the wording of the pronoun rule per
 * language) and the `{name}`/`**{name}**` note for the greeting. Keys are bare
 * leaf paths; only leaves present in the input are returned; any file but
 * main_chat/welcome.json → undefined.
 */

const ROOT = join(import.meta.dir, '..');
const CHIP_NOTE_START = 'Готовая реплика пользователя:';
const GREETING_NOTE_START = '{name} — плейсхолдер';
const OWN_CHIP = { '/quickReplies/fallback/vent': 'Мне нужно просто выговориться' };
const PRONOUN_NEVER = 'поставь первым другое слово, а «я» оставь внутри предложения';
const PRONOUN_ONCE = 'не более чем в одной реплике группы';

describe('contentNotesFor (main_chat/welcome.json)', () => {
  test('реплика-кнопка: заметка для quickReplies/goals/vent/anxiety и quickReplies/fallback/vent', () => {
    const notes = contentNotesFor('main_chat/welcome.json', {
      '/quickReplies/goals/vent/anxiety': 'Сейчас очень тревожно, хочу рассказать, что на душе',
      '/quickReplies/fallback/vent': 'Мне нужно просто выговориться',
      '/welcome/intro': 'Здесь ты можешь разобраться в своих мыслях и чувствах',
    });
    expect(notes?.['quickReplies/goals/vent/anxiety']).toStartWith(CHIP_NOTE_START);
    expect(notes?.['quickReplies/fallback/vent']).toStartWith(CHIP_NOTE_START);
    expect(notes?.['welcome/intro']).toBeUndefined();
    expect(Object.keys(notes ?? {}).sort()).toEqual([
      'quickReplies/fallback/vent',
      'quickReplies/goals/vent/anxiety',
    ]);
  });

  test('ключи без ведущего слэша тоже работают', () => {
    const notes = contentNotesFor('main_chat/welcome.json', {
      'quickReplies/goals/vent/anxiety': 'Сейчас очень тревожно',
      'quickReplies/fallback/vent': 'Мне нужно просто выговориться',
    });
    expect(Object.keys(notes ?? {}).sort()).toEqual([
      'quickReplies/fallback/vent',
      'quickReplies/goals/vent/anxiety',
    ]);
  });

  test('greetingNamed: заметка про {name} и **{name}**', () => {
    const notes = contentNotesFor('main_chat/welcome.json', {
      '/welcome/greetingNamed': 'Привет, **{name}**! 👋',
    });
    expect(notes?.['welcome/greetingNamed']).toStartWith(GREETING_NOTE_START);
  });

  test('чужой файл — undefined', () => {
    expect(contentNotesFor('tests/test-list.json', { '/a': 'b' })).toBeUndefined();
    expect(contentNotesFor('main_chat/other.json', { '/quickReplies/fallback/vent': 'x' })).toBeUndefined();
  });

  test('relPath с обратными слэшами нормализуется', () => {
    const notes = contentNotesFor('main_chat\\welcome.json', {
      '/welcome/greetingNamed': 'Привет, **{name}**!',
    });
    expect(notes?.['welcome/greetingNamed']).toStartWith(GREETING_NOTE_START);
  });
});

describe('openingHintFor (каким словом начинать перевод реплики)', () => {
  const GENERIC = openingHintFor('xyz qqq');

  test('двухсловный ключ важнее одного слова', () => {
    expect(openingHintFor('Мне интересно, что ты умеешь')).toBe(
      'начни с вводной конструкции «мне интересно»',
    );
    expect(openingHintFor('Всё время откладываю дела')).toContain('«всё время»');
    expect(openingHintFor('С чего начать, чтобы наладить отношения?')).toContain('«с чего»');
    expect(openingHintFor('Как лучше отмечать ссоры в семье?')).toContain('«как лучше»');
  });

  test('одно слово из двусловного ключа не перехватывает', () => {
    expect(openingHintFor('Мне нужно просто выговориться')).toBe(
      'начни с конструкции, соответствующей «мне»',
    );
    expect(openingHintFor('Всё откладываю на потом')).toContain('«всё»');
    expect(openingHintFor('Как вести себя во время приступа?')).toContain('«как»');
  });

  test('первое слово оригинала задаёт указание', () => {
    expect(openingHintFor('Почему возникают панические атаки?')).toContain('«почему»');
    expect(openingHintFor('ПОСОВЕТУЙ, что делать')).toContain('повелительном наклонении');
    expect(openingHintFor('Мы постоянно ссоримся.')).toContain('«мы»');
  });

  test('неизвестное начало — общее указание', () => {
    expect(GENERIC).toBe(
      'начинай с той же части речи, что первое слово оригинала, и не с подлежащего-местоимения',
    );
  });

  test('у всех 69 реплик русского файла есть конкретное указание', () => {
    const ROOT = join(import.meta.dir, '..');
    const ru = JSON.parse(
      readFileSync(join(ROOT, 'src', 'i18n', 'ru', 'main_chat', 'welcome.json'), 'utf8'),
    );
    const chips: Array<[string, string]> = [
      ...Object.values(ru.quickReplies.goals).flatMap((g: any) =>
        Object.entries(g).map(([p, t]: [string, string]) => [`goals:${p}`, t]),
      ),
      ...Object.entries(ru.quickReplies.fallback).map(([p, t]: [string, string]) => [`fallback:${p}`, t]),
    ];
    expect(chips.length).toBe(69);
    for (const [name, chip] of chips) {
      expect(openingHintFor(chip), `реплика ${name}: «${chip}»`).not.toBe(GENERIC);
    }
  });
});

describe('подлежащее-местоимение первым словом: заметка зависит от языка', () => {
  test('без языка и в языках с опускаемым «я»: «я» первым словом не ставится, но остаётся внутри предложения', () => {
    const withoutLang = contentNotesFor('main_chat/welcome.json', OWN_CHIP)!;
    expect(withoutLang['quickReplies/fallback/vent']).toContain(PRONOUN_NEVER);
    expect(withoutLang['quickReplies/fallback/vent']).not.toContain(PRONOUN_ONCE);
    for (const lang of ['en', 'es', 'it', 'pt', 'pl', 'cs', 'uk', 'tr', 'ko', 'ar', 'he']) {
      const note = contentNotesFor('main_chat/welcome.json', OWN_CHIP, lang)!;
      expect(note['quickReplies/fallback/vent'], lang).toContain(PRONOUN_NEVER);
      expect(note['quickReplies/fallback/vent'], lang).not.toContain(PRONOUN_ONCE);
    }
  });

  test('de/fr/nl/sv: «я» может стоять первым словом не более чем в одной реплике группы', () => {
    for (const lang of ['de', 'fr', 'nl', 'sv']) {
      expect(PRONOUN_REQUIRED.has(lang), lang).toBe(true);
      const note = contentNotesFor('main_chat/welcome.json', OWN_CHIP, lang.toUpperCase())!;
      expect(note['quickReplies/fallback/vent'], lang).toContain(PRONOUN_ONCE);
      expect(note['quickReplies/fallback/vent'], lang).not.toContain('Первым словом не ставь');
    }
  });

  test('подсказка ремонта не требует «сказуемого без подлежащего»: живые обороты описаны для каждого переводимого языка, кроме японского', () => {
    const langs = readdirSync(join(ROOT, 'src', 'i18n'), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    expect(langs).toContain('es');
    for (const lang of langs) {
      const patterns = openingPatternsFor(lang);
      if (lang === 'ru' || lang === 'ja') {
        expect(patterns, lang).toBeUndefined();
        continue;
      }
      // Examples of the language itself, not a generic «begin with a verb».
      expect(patterns, lang).toContain('…');
      expect(patterns!.length, lang).toBeGreaterThan(120);
    }
  });
});

describe('isOrderChip — реплика-просьба к помощнику', () => {
  test('императив в начале русского оригинала — просьба к помощнику', () => {
    expect(isOrderChip('Посоветуй технику, чтобы успокоиться')).toBe(true);
    expect(isOrderChip('Расскажи, как ты помогаешь')).toBe(true);
    expect(isOrderChip('Давай отмечать, как складываются отношения с партнёром')).toBe(true);
    // The person's own words are not an order.
    expect(isOrderChip('Начнём с сегодняшнего дня — хочу отмечать свою тревогу')).toBe(false);
    expect(isOrderChip('Мне нужно просто выговориться')).toBe(false);
    expect(isOrderChip('Попробую начать с главного — сложности в отношениях')).toBe(false);
    // Every Russian chip of the real file: exactly the imperative ones.
    const ru = JSON.parse(
      readFileSync(join(ROOT, 'src', 'i18n', 'ru', 'main_chat', 'welcome.json'), 'utf8'),
    );
    const chips: string[] = [
      ...Object.values(ru.quickReplies.goals).flatMap((g: any) => Object.values(g) as string[]),
      ...Object.values(ru.quickReplies.fallback),
    ];
    const orders = chips.filter(isOrderChip);
    expect(orders).toHaveLength(11);
    for (const chip of orders) {
      expect(chip).toMatch(/^(Посоветуй|Подскажи|Покажи|Научи|Помоги|Расскажи|Давай)/u);
    }
  });
});
