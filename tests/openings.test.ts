import { describe, test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  openingOf,
  startsWithSubjectPronoun,
  chipLayoutOf,
  findOpeningViolations,
  type ChipLayout,
} from '../scripts/lib/openings.js';
import { flattenLeaves, type Leaves } from '../scripts/lib/tree.js';

/**
 * One definition of the «different openings» rule (openings.ts): the guard
 * test of main-chat-welcome and the targeted repair (opening-repair.ts) must
 * look at the translations with the same eyes — the first word, the pronoun
 * table, the group layout and the «other»/«explore» cross pair.
 */

const ROOT = join(import.meta.dir, '..');

describe('openingOf — первое слово реплики', () => {
  test('четыре примера из правила: апострофы, кавычки, испанский вопрос', () => {
    expect(openingOf("I'm worried all the time")).toBe("i'm");
    expect(openingOf('“Not sure how to start…”')).toBe('not');
    expect(openingOf('¿Qué puedo hacer con la ansiedad?')).toBe('qué');
    expect(openingOf('"Lass uns heute anfangen"')).toBe('lass');
  });

  test('типографские апострофы равны прямому (U+2019 и U+02BC → U+0027)', () => {
    expect(openingOf('I’m okay, thanks')).toBe("i'm");
    expect(openingOf('Iʼm okay, thanks')).toBe("i'm");
    expect(openingOf("I'm okay, thanks")).toBe(openingOf('I’m okay, thanks'));
  });

  test('французский с языком: «Je» и «J’…» — одно начало «je»', () => {
    expect(openingOf("J'ai du mal à dormir", 'fr')).toBe('je');
    expect(openingOf('Je ne sais pas par où commencer', 'fr')).toBe('je');
    expect(openingOf("J'essaye de dormir", 'FR')).toBe('je');
    // Without a language (or for another language) the token stays as is.
    expect(openingOf("J'ai du mal à dormir")).toBe("j'ai");
    expect(openingOf("J'ai du mal à dormir", 'de')).toBe("j'ai");
  });

  test('пустая реплика → пустое начало', () => {
    expect(openingOf('')).toBe('');
    expect(openingOf('   ')).toBe('');
    expect(openingOf('«»')).toBe('');
  });

  test('ведущая пунктуация с пробелом: первое слово — слово реплики, а не пустота', () => {
    expect(openingOf('— I need help')).toBe('i');
    expect(startsWithSubjectPronoun('— I need help', 'en')).toBe(true);
    expect(openingOf('« Я хочу поговорить »', 'ru')).toBe('я');
    // Punctuation glued to the word inside the line is still stripped from the token.
    expect(openingOf('— I, uh, need help')).toBe('i');
  });
});

describe('openingOf — пунктуация без пробела внутри первого слова', () => {
  test('приклеенная пунктуация закрывает слово; апостроф, дефис и диакритика остаются внутри', () => {
    expect(openingOf('I—honestly, I feel lost')).toBe('i');
    expect(startsWithSubjectPronoun('I—honestly, I feel lost', 'en')).toBe(true);
    expect(openingOf('저는—그냥 지쳤어요', 'ko')).toBe('저는');
    expect(openingOf('أنا—وحيد', 'ar')).toBe('أنا');
    // The apostrophe of a contraction and the hyphen of a compound stay inside the word.
    expect(openingOf('I’m—honestly—lost')).toBe("i'm");
    expect(openingOf('Self-care is hard')).toBe('self-care');
    expect(openingOf('Proposez-moi une technique', 'fr')).toBe('proposez-moi');
    // Combining marks belong to the letter: tr «İçimi», ar «حدّثني».
    expect(openingOf('İçimi dökmek istiyorum', 'tr')).toBe('i\u0307çimi');
    expect(openingOf('حدّثني كيف تساعد', 'ar')).toBe('حدّثني');
  });

  test('совпадение видно и при приклеенной пунктуации: «Not—really sure» и «Not sure»', () => {
    const layout: ChipLayout = {
      groups: {
        'quickReplies/fallback': ['quickReplies/fallback/vent', 'quickReplies/fallback/insight'],
      },
      crossPairs: [],
    };
    const violations = findOpeningViolations(
      layout,
      { '/quickReplies/fallback/vent': 'Not—really sure', '/quickReplies/fallback/insight': 'Not sure' },
      'en',
    );
    expect(violations.map((v) => [v.leaf, v.reason, v.opening])).toEqual([
      ['quickReplies/fallback/insight', 'duplicate', 'not'],
    ]);
  });
});

describe('startsWithSubjectPronoun — подлежащее-местоимение первого лица', () => {
  test('позитивы: en, ko, pt_br, es, ar', () => {
    expect(startsWithSubjectPronoun("I'm always tired", 'en')).toBe(true);
    expect(startsWithSubjectPronoun('I’ve tried everything', 'en')).toBe(true);
    expect(startsWithSubjectPronoun('저는 매일 불안해요', 'ko')).toBe(true);
    expect(startsWithSubjectPronoun('Eu tenho medo', 'pt_br')).toBe(true);
    expect(startsWithSubjectPronoun('أنا قلق', 'ar')).toBe(true);
    expect(startsWithSubjectPronoun('Yo no sé', 'es')).toBe(true);
  });

  test('язык с обязательным «я»: местоимение — обычное начало, само по себе не нарушение', () => {
    expect(startsWithSubjectPronoun('Ich habe keine Kraft', 'de')).toBe(false);
    expect(startsWithSubjectPronoun("J'ai du mal à dormir", 'fr')).toBe(false);
    expect(startsWithSubjectPronoun('Je ne sais pas', 'fr')).toBe(false);
    expect(startsWithSubjectPronoun('Ik weet het niet', 'nl')).toBe(false);
    expect(startsWithSubjectPronoun('Jag känner mig orolig', 'sv')).toBe(false);
  });

  test('негативы: «It», «Jouer», «Estoy», неизвестный язык', () => {
    expect(startsWithSubjectPronoun('It helps me breathe', 'en')).toBe(false);
    expect(startsWithSubjectPronoun('Jouer avec le chat', 'fr')).toBe(false);
    expect(startsWithSubjectPronoun('Estoy cansado', 'es')).toBe(false);
    expect(startsWithSubjectPronoun('I need help', 'unknown_lang')).toBe(false);
  });
});

describe('chipLayoutOf — раскладка чипов', () => {
  test('на настоящем RU-файле: 6 групп 13/13/13/13/13/4, 5 кросс-пар', () => {
    const ru = JSON.parse(readFileSync(join(ROOT, 'src', 'i18n', 'ru', 'main_chat', 'welcome.json'), 'utf8'));
    const layout = chipLayoutOf('main_chat/welcome.json', flattenLeaves(ru))!;
    const sizes = Object.values(layout.groups).map((g) => g.length).sort((a, b) => b - a);
    expect(Object.keys(layout.groups)).toHaveLength(6);
    expect(sizes).toEqual([13, 13, 13, 13, 13, 4]);
    expect(layout.crossPairs).toHaveLength(5);
    for (const [goalOther, fallbackExplore] of layout.crossPairs) {
      expect(goalOther).toMatch(/^quickReplies\/goals\/[^/]+\/other$/);
      expect(fallbackExplore).toBe('quickReplies/fallback/explore');
    }
    for (const chips of Object.values(layout.groups)) {
      for (const p of chips) expect(p.startsWith('quickReplies/')).toBe(true);
    }
    // Chip order = the key order of the RU file.
    expect(layout.groups['quickReplies/fallback']).toEqual([
      'quickReplies/fallback/vent',
      'quickReplies/fallback/insight',
      'quickReplies/fallback/techniques',
      'quickReplies/fallback/explore',
    ]);
  });

  test('другой файл и win-пути: main_chat/other.json → undefined, backslashes нормализуются', () => {
    const ruLeaves: Leaves = { '/quickReplies/fallback/vent': 'х' };
    expect(chipLayoutOf('main_chat/other.json', ruLeaves)).toBeUndefined();
    expect(chipLayoutOf('tests\\main_chat\\welcome.json', ruLeaves)).toBeUndefined();
    const win = chipLayoutOf('main_chat\\welcome.json', ruLeaves);
    expect(win).toBeDefined();
  });
});

describe('findOpeningViolations — детект нарушений', () => {
  // Synthetic layout: one fallback group and one goal.
  const ruLeaves: Leaves = {
    '/welcome/greeting': 'Привет!',
    '/quickReplies/fallback/vent': 'Мне нужно выговориться',
    '/quickReplies/fallback/insight': 'Хочу разобраться в себе',
    '/quickReplies/fallback/explore': 'Расскажи, как ты помогаешь',
    '/quickReplies/goals/vent/anxiety': 'Сейчас очень тревожно',
    '/quickReplies/goals/vent/other': 'Хочу просто поговорить',
  };
  const layout = chipLayoutOf('main_chat/welcome.json', ruLeaves)!;

  test('чистый набор (настоящий RU-файл как перевод) → []', () => {
    const ru = JSON.parse(readFileSync(join(ROOT, 'src', 'i18n', 'ru', 'main_chat', 'welcome.json'), 'utf8'));
    const realLayout = chipLayoutOf('main_chat/welcome.json', flattenLeaves(ru))!;
    expect(findOpeningViolations(realLayout, flattenLeaves(ru), 'en')).toEqual([]);
  });

  test('два чипа с одинаковым началом → ОДНО нарушение у второго, others называет первого', () => {
    const translated: Leaves = {
      '/quickReplies/fallback/vent': 'Let it all out',
      '/quickReplies/fallback/insight': 'Let me understand myself',
    };
    const violations = findOpeningViolations(layout, translated, 'en');
    expect(violations).toHaveLength(1);
    expect(violations[0]!.leaf).toBe('quickReplies/fallback/insight');
    expect(violations[0]!.reason).toBe('duplicate');
    expect(violations[0]!.opening).toBe('let');
    expect(violations[0]!.others).toEqual([
      { leaf: 'quickReplies/fallback/vent', text: 'Let it all out' },
    ]);
  });

  test('реплика с подлежащего-местоимения → reason pronoun, others пуст', () => {
    const translated: Leaves = {
      '/quickReplies/fallback/vent': "I'll talk about anything",
    };
    const violations = findOpeningViolations(layout, translated, 'en');
    expect(violations).toHaveLength(1);
    expect(violations[0]!.reason).toBe('pronoun');
    expect(violations[0]!.leaf).toBe('quickReplies/fallback/vent');
    expect(violations[0]!.others).toEqual([]);
  });

  test('ведущая пунктуация не прячет подлежащее-местоимение: «— I need help» — нарушение', () => {
    const translated: Leaves = {
      '/quickReplies/fallback/vent': '— I need help',
      '/quickReplies/fallback/insight': 'Want to understand myself',
    };
    const violations = findOpeningViolations(layout, translated, 'en');
    expect(violations.map((v) => [v.leaf, v.reason])).toEqual([
      ['quickReplies/fallback/vent', 'pronoun'],
    ]);
  });

  test('de: две реплики с «Ich» в начале — совпадение; «Ich will …» и «Heute will ich …» — разные', () => {
    const twins: Leaves = {
      '/quickReplies/fallback/vent': 'Ich will mich einfach aussprechen',
      '/quickReplies/fallback/insight': 'Ich möchte mich selbst verstehen',
    };
    const violations = findOpeningViolations(layout, twins, 'de');
    expect(violations.map((v) => [v.leaf, v.reason, v.opening])).toEqual([
      ['quickReplies/fallback/insight', 'duplicate', 'ich'],
    ]);
    const distinct: Leaves = {
      '/quickReplies/fallback/vent': 'Ich will mich einfach aussprechen',
      '/quickReplies/fallback/insight': 'Heute möchte ich mich selbst verstehen',
    };
    expect(findOpeningViolations(layout, distinct, 'de')).toEqual([]);
  });

  test('de/fr/nl/sv: одна реплика группы может начинаться с «я» — само по себе это не нарушение', () => {
    const one: Leaves = { '/quickReplies/fallback/vent': 'Ich will mich einfach aussprechen' };
    expect(findOpeningViolations(layout, one, 'de')).toEqual([]);
    expect(findOpeningViolations(layout, { '/quickReplies/fallback/vent': "J'ai besoin de parler" }, 'fr')).toEqual([]);
    expect(findOpeningViolations(layout, { '/quickReplies/fallback/vent': 'Ik wil gewoon praten' }, 'nl')).toEqual([]);
    expect(findOpeningViolations(layout, { '/quickReplies/fallback/vent': 'Jag vill bara prata' }, 'sv')).toEqual([]);
  });

  test('fr: «Je …» и «J’…» в одной группе — совпадение по началу «je»', () => {
    const twins: Leaves = {
      '/quickReplies/fallback/vent': "J'ai besoin de parler",
      '/quickReplies/fallback/insight': 'Je veux me comprendre',
    };
    expect(findOpeningViolations(layout, twins, 'fr').map((v) => [v.leaf, v.opening])).toEqual([
      ['quickReplies/fallback/insight', 'je'],
    ]);
  });

  test('кросс-пара: «Другое» цели совпало с общей «Посмотреть» — виноват чип цели', () => {
    const translated: Leaves = {
      '/quickReplies/fallback/vent': 'Let it all out',
      '/quickReplies/fallback/explore': "Let's see what you can do",
      '/quickReplies/goals/vent/anxiety': 'Feeling anxious right now',
      '/quickReplies/goals/vent/other': "Let's talk it through",
    };
    const violations = findOpeningViolations(layout, translated, 'en');
    expect(violations).toHaveLength(1);
    expect(violations[0]!.leaf).toBe('quickReplies/goals/vent/other');
    expect(violations[0]!.reason).toBe('duplicate');
    expect(violations[0]!.others).toEqual([
      { leaf: 'quickReplies/fallback/explore', text: "Let's see what you can do" },
    ]);
  });

  test('ключи перевода со слэшем и без — оба вида работают', () => {
    const bare: Leaves = {
      'quickReplies/fallback/vent': 'Let it all out',
      'quickReplies/fallback/insight': 'Let me understand myself',
    };
    expect(findOpeningViolations(layout, bare, 'en')).toHaveLength(1);
    const slashed: Leaves = {
      '/quickReplies/fallback/vent': 'Let it all out',
      '/quickReplies/fallback/insight': 'Let me understand myself',
    };
    expect(findOpeningViolations(layout, slashed, 'en')).toHaveLength(1);
  });

  test('ja всегда []: нет пробелов, первое слово — вся реплика', () => {
    const translated: Leaves = {
      '/quickReplies/fallback/vent': 'I just need to vent',
      '/quickReplies/fallback/insight': 'I want to understand myself',
    };
    expect(findOpeningViolations(layout, translated, 'ja')).toEqual([]);
  });
});

describe('кросс-пара — только «Другое» цели и общая «Посмотреть»', () => {
  const LAYOUT: ChipLayout = {
    groups: {
      'quickReplies/goals/vent': [
        'quickReplies/goals/vent/anxiety',
        'quickReplies/goals/vent/other',
      ],
      'quickReplies/fallback': ['quickReplies/fallback/explore'],
    },
    crossPairs: [['quickReplies/goals/vent/other', 'quickReplies/fallback/explore']],
  };

  test('обычная реплика цели с тем же началом, что «Посмотреть», — не нарушение (в одном ряду их не бывает)', () => {
    const violations = findOpeningViolations(
      LAYOUT,
      {
        '/quickReplies/goals/vent/anxiety': 'Tell me how to start',
        '/quickReplies/goals/vent/other': 'Just want to vent',
        '/quickReplies/fallback/explore': 'Tell me how you help',
      },
      'en',
    );
    expect(violations).toEqual([]);
  });

  test('«Другое» цели с тем же началом, что «Посмотреть», — нарушение на реплике цели', () => {
    const violations = findOpeningViolations(
      LAYOUT,
      {
        '/quickReplies/goals/vent/anxiety': 'Feeling anxious',
        '/quickReplies/goals/vent/other': 'Tell me how to start',
        '/quickReplies/fallback/explore': 'Tell me how you help',
      },
      'en',
    );
    expect(violations.map((v) => [v.leaf, v.reason])).toEqual([
      ['quickReplies/goals/vent/other', 'duplicate'],
    ]);
    expect(violations[0]!.others.map((o) => o.leaf)).toEqual(['quickReplies/fallback/explore']);
  });
});
