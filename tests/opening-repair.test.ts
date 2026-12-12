import { describe, test, expect } from 'bun:test';
import { repairOpenings, repairContentRejection } from '../scripts/lib/opening-repair.js';
import { isOrderChip, openingHintFor, openingPatternsFor } from '../scripts/lib/content-notes.js';
import type { Leaves } from '../scripts/lib/tree.js';
import type { StageClient, StageRequest } from '../scripts/lib/pipeline.js';

/**
 * Targeted repair of chip openings (opening-repair.ts): a small request
 * repairs ONE violating chip — the Russian original, the required opening
 * (meta), the natural-opening patterns of the language (style), the banned
 * openings and the already rejected variants are all in the model's hands;
 * answers reach `result` only through the whole per-leaf guard and a repeat
 * check of the rule.
 */

const RU_LEAVES: Leaves = {
  '/quickReplies/fallback/vent': 'Мне нужно выговориться',
  '/quickReplies/fallback/insight': 'Хочу разобраться в себе',
  '/quickReplies/fallback/explore': 'Расскажи, как ты помогаешь',
};
const REL = 'main_chat/welcome.json';

/** Fake StageClient: answers by script, every request is collected in calls. */
function fakeClient(script: Array<(call: number, req: StageRequest) => string>): {
  client: StageClient;
  calls: StageRequest[];
} {
  const calls: StageRequest[] = [];
  return {
    calls,
    client: {
      name: 'fake',
      async complete(req: StageRequest) {
        const call = calls.length;
        calls.push(req);
        return script[Math.min(call, script.length - 1)]!(call, req);
      },
    },
  };
}

function run(o: Partial<Parameters<typeof repairOpenings>[0]> & { client: StageClient; result: any }) {
  return repairOpenings({
    lang: 'en',
    kind: 'ui',
    relPath: REL,
    ruLeaves: RU_LEAVES,
    sourceLocale: 'ru',
    ...o,
  } as Parameters<typeof repairOpenings>[0]);
}

describe('repairOpenings — точечный ремонт начал реплик', () => {
  test('запрос несёт русский текст, подсказку meta, обороты языка и запрещённые начала; хороший ответ применён', async () => {
    const { client, calls } = fakeClient([
      () =>
        JSON.stringify({
          data: { 'quickReplies/fallback/vent': 'Just need to let it out' },
        }),
    ]);
    const result: any = {
      quickReplies: {
        fallback: {
          vent: 'I just need to vent',
          insight: 'Want to make sense of it',
          explore: 'Tell me how you help',
        },
      },
    };
    const res = await run({ client, result });
    expect(calls).toHaveLength(1);
    const body = JSON.parse(calls[0]!.user);
    expect(body.data['quickReplies/fallback/vent']).toBe('Мне нужно выговориться');
    expect(body.meta['quickReplies/fallback/vent']).toBe(
      openingHintFor('Мне нужно выговориться'),
    );
    expect(body.style.rule).toBe(openingPatternsFor('en'));
    // The original is the person's own line, not a request to the assistant.
    expect(body.style.isOrder).toBe(false);
    expect(body.style.note).toContain('НЕ просьба');
    expect(body.problem.current).toBe('I just need to vent');
    expect(body.problem.startsWithSubjectPronoun).toBe(true);
    expect(body.problem.bannedOpenings).toEqual(expect.arrayContaining(['i', 'want', 'tell']));
    expect(body.siblings.map((s: any) => s.text)).toEqual([
      'Want to make sense of it',
      'Tell me how you help',
    ]);
    expect(calls[0]!.jsonMode).toBe(true);
    expect(calls[0]!.maxTokens).toBe(2048);
    expect(result.quickReplies.fallback.vent).toBe('Just need to let it out');
    expect(res).toEqual({ before: 1, fixed: 1, repaired: ['quickReplies/fallback/vent'], failed: [], after: 0 });
  });

  test('реплика-просьба к помощнику: style.isOrder = true, записано, что перевод — тоже просьба', async () => {
    const { client, calls } = fakeClient([
      () => JSON.stringify({ data: { 'quickReplies/fallback/explore': 'Explain how you help' } }),
    ]);
    const result: any = {
      quickReplies: {
        fallback: {
          vent: 'Let it all out',
          insight: 'Want to make sense of it',
          explore: 'Let me hear how you help',
        },
      },
    };
    await run({ client, result });
    const body = JSON.parse(calls[0]!.user);
    expect(body.style.isOrder).toBe(true);
    expect(body.style.note).toContain('просьба к помощнику');
  });

  test('ответ с запрещённым началом отклонён, следующая попытка несёт rejectedAttempts', async () => {
    const { client, calls } = fakeClient([
      () => JSON.stringify({ data: { 'quickReplies/fallback/insight': 'Let me sort it out' } }),
      () => JSON.stringify({ data: { 'quickReplies/fallback/insight': 'Want to get clarity' } }),
    ]);
    const result: any = {
      quickReplies: {
        fallback: {
          vent: 'Let it all out',
          insight: 'Let me think',
          explore: 'Tell me how you help',
        },
      },
    };
    const res = await run({ client, result });
    expect(calls).toHaveLength(2);
    const first = JSON.parse(calls[0]!.user);
    expect(first.problem.sameOpeningAs).toEqual([{ text: 'Let it all out' }]);
    const second = JSON.parse(calls[1]!.user);
    expect(second.problem.rejectedAttempts).toHaveLength(1);
    expect(second.problem.rejectedAttempts[0].text).toBe('Let me sort it out');
    expect(second.problem.rejectedAttempts[0].why).toContain('начало');
    expect(result.quickReplies.fallback.insight).toBe('Want to get clarity');
    expect(result.quickReplies.fallback.vent).toBe('Let it all out');
    expect(res).toEqual({ before: 1, fixed: 1, repaired: ['quickReplies/fallback/insight'], failed: [], after: 0 });
  });

  test('кандидат с началом ПОСЛЕДУЮЩЕЙ реплики отклонён — правильная реплика не переписывается', async () => {
    const { client, calls } = fakeClient([
      () => JSON.stringify({ data: { 'quickReplies/fallback/vent': 'Want to talk to someone' } }),
      () => JSON.stringify({ data: { 'quickReplies/fallback/vent': 'Just need to talk' } }),
    ]);
    const result: any = {
      quickReplies: {
        fallback: {
          vent: 'I need to talk',
          insight: 'Want to understand myself',
          explore: 'Tell me how you help',
        },
      },
    };
    const res = await run({ client, result });
    // findOpeningViolations blames the LATER chip of a duplicate: without the
    // check the first answer is accepted and `insight` (correct until then) is
    // sent to the repair.
    expect(calls.map((c) => Object.keys(JSON.parse(c.user).data))).toEqual([
      ['quickReplies/fallback/vent'],
      ['quickReplies/fallback/vent'],
    ]);
    expect(JSON.parse(calls[1]!.user).problem.rejectedAttempts[0].why).toContain('«want»');
    expect(result.quickReplies.fallback.insight).toBe('Want to understand myself');
    expect(result.quickReplies.fallback.vent).toBe('Just need to talk');
    expect(res).toEqual({ before: 1, fixed: 1, repaired: ['quickReplies/fallback/vent'], failed: [], after: 0 });
  });

  test('три плохих ответа: лист в failed, значение не тронуто, after = before', async () => {
    const { client, calls } = fakeClient([
      (call) =>
        JSON.stringify({
          data: { 'quickReplies/fallback/vent': `I want to talk, try ${call + 1}` },
        }),
    ]);
    const result: any = {
      quickReplies: {
        fallback: {
          vent: 'I need to talk',
          insight: 'Want to make sense of it',
          explore: 'Tell me how you help',
        },
      },
    };
    const res = await run({ client, result });
    expect(calls).toHaveLength(3);
    expect(result.quickReplies.fallback.vent).toBe('I need to talk');
    expect(res.fixed).toBe(0);
    expect(res.failed).toEqual(['quickReplies/fallback/vent']);
    expect(res.before).toBe(1);
    expect(res.after).toBe(1);
  });

  test('два нарушения подряд починены: before 2 → after 0, fixed 2', async () => {
    const { client } = fakeClient([
      () => JSON.stringify({ data: { 'quickReplies/fallback/vent': 'Just need to talk' } }),
      () => JSON.stringify({ data: { 'quickReplies/fallback/insight': 'Want clarity now' } }),
    ]);
    const result: any = {
      quickReplies: {
        fallback: {
          vent: 'I need to talk',
          insight: 'I want clarity',
          explore: 'Tell me how you help',
        },
      },
    };
    const res = await run({ client, result });
    expect(result.quickReplies.fallback.vent).toBe('Just need to talk');
    expect(result.quickReplies.fallback.insight).toBe('Want clarity now');
    expect(res).toEqual({
      before: 2,
      fixed: 2,
      repaired: ['quickReplies/fallback/vent', 'quickReplies/fallback/insight'],
      failed: [],
      after: 0,
    });
  });

  test('файл без раскладки чипов: нули и ни одного вызова модели', async () => {
    const { client, calls } = fakeClient([
      () => {
        throw new Error('модель не должна вызываться');
      },
    ]);
    const result: any = { some: { key: 'value' } };
    const res = await run({ client, result, relPath: 'main_chat/other.json' });
    expect(calls).toHaveLength(0);
    expect(res).toEqual({ before: 0, fixed: 0, repaired: [], failed: [], after: 0 });
    expect(result.some.key).toBe('value');
  });

  test('ремонт переписал реплику вне todo — её путь вернулся для коллегии', async () => {
    const { client, calls } = fakeClient([
      () => JSON.stringify({ data: { 'quickReplies/fallback/insight': 'Just want to understand myself' } }),
    ]);
    const result: any = {
      quickReplies: {
        fallback: {
          vent: 'Want to talk', // fresh translation, in todo
          insight: 'Want to make sense of it', // on disk, already marked translated — NOT in todo
          explore: 'Tell me how you help',
        },
      },
    };
    const res = await run({ client, result });
    expect(calls.map((c) => Object.keys(JSON.parse(c.user).data))).toEqual([['quickReplies/fallback/insight']]);
    expect(result.quickReplies.fallback.vent).toBe('Want to talk');
    expect(result.quickReplies.fallback.insight).toBe('Just want to understand myself');
    expect(res).toEqual({
      before: 1,
      fixed: 1,
      repaired: ['quickReplies/fallback/insight'],
      failed: [],
      after: 0,
    });
  });
});

describe('repairContentRejection — ремонт не должен портить смысл реплики', () => {
  const QUESTION_LEAF: Leaves = {
    '/quickReplies/fallback/vent': 'Мне нужно просто выговориться',
    '/quickReplies/fallback/insight': 'Хочу разобраться в себе',
    '/quickReplies/fallback/explore': 'Расскажи, как ты помогаешь',
    '/quickReplies/fallback/techniques': 'Посоветуй технику, чтобы успокоиться',
  };
  const QUESTION_RU: Leaves = {
    '/quickReplies/goals/track/sleep': 'Как лучше отмечать, спокойно ли проходит день дома?',
    '/quickReplies/goals/track/anger': 'Можно ли отслеживать, когда я злюсь и из-за чего?',
  };

  test('потерянный вопросительный знак — отклонено; вопрос на месте — принято', () => {
    expect(repairContentRejection(QUESTION_RU['/quickReplies/goals/track/sleep']!, 'Track my days at home', 'en')).toBe(
      'потерян вопросительный знак',
    );
    expect(
      repairContentRejection(
        QUESTION_RU['/quickReplies/goals/track/sleep']!,
        'What’s the best way to track if things are calm at home?',
        'en',
      ),
    ).toBeNull();
    // fullwidth and Arabic question marks count as questions too
    expect(repairContentRejection('今から始めてもいいですか？', '今日から始めたいです', 'ja')).toBe(
      'потерян вопросительный знак',
    );
    expect(repairContentRejection('هل يمكنني تتبع قلقي؟', 'أريد أن أتتبع قلقي', 'ar')).toBe(
      'потерян вопросительный знак',
    );
  });

  test('английский приказ помощнику вместо слов человека — отклонено', () => {
    const own = 'Начнём с сегодняшнего дня — хочу отмечать свою тревогу';
    expect(repairContentRejection(own, 'Start today by tracking my anxiety', 'en')).toBe(
      'читается как приказ помощнику или телеграфная записка (нет подлежащего)',
    );
    expect(repairContentRejection('Попробую вести дневник: что радует, а что нет', 'Try journaling: what brings joy', 'en')).not.toBeNull();
    expect(repairContentRejection('Буду отмечать, когда бывают панические атаки', 'Log my panic attacks as they happen', 'en')).not.toBeNull();
    expect(repairContentRejection('Нужно отмечать, как я отношусь к себе', 'Should track how I feel about myself', 'en')).not.toBeNull();
    // «Shall we…» is the opening the hint for «начнём» recommends: a question
    // with a first-person subject, not an order.
    expect(repairContentRejection(own, 'Shall we start today?', 'en')).toBeNull();
    expect(repairContentRejection(own, 'Should I start today?', 'en')).toBeNull();
    // Addressing the assistant, or a question that is still an order, stays rejected.
    expect(repairContentRejection(own, 'Will you help me start?', 'en')).not.toBeNull();
    expect(repairContentRejection('Не могу нормально спать', 'Help me understand why?', 'en')).not.toBeNull();
  });

  test('вопрос со вспомогательным do — живая речь, не приказ; приказ с do остаётся отклонённым', () => {
    const own = 'Нужно отмечать, как я отношусь к себе в течение дня';
    const question = 'Можно ли отслеживать, когда я злюсь и из-за чего?';
    // A first-person question — like «Shall we…».
    expect(repairContentRejection(own, 'Do I need to track my anxiety?', 'en')).toBeNull();
    expect(repairContentRejection(question, 'Do we need to track anger?', 'en')).toBeNull();
    // A question the original asks: «do» is the auxiliary, not an order.
    expect(
      repairContentRejection('Почему возникают панические атаки? Хочу разобраться', 'Do panic attacks happen suddenly?', 'en'),
    ).toBeNull();
    // The same question for a statement original, an order with «do», and addressing the assistant stay rejected.
    expect(
      repairContentRejection('Бывают панические атаки, мне нужно об этом говорить', 'Do panic attacks happen suddenly?', 'en'),
    ).not.toBeNull();
    expect(repairContentRejection(own, 'Do it now', 'en')).not.toBeNull();
    expect(repairContentRejection(question, 'Do it now?', 'en')).not.toBeNull();
    expect(repairContentRejection(question, 'Do me a favour?', 'en')).not.toBeNull();
    expect(repairContentRejection(question, 'Do something about it?', 'en')).not.toBeNull();
    expect(repairContentRejection(question, 'Do you think I should track it?', 'en')).not.toBeNull();
    expect(repairContentRejection(own, 'Tell me how?', 'en')).not.toBeNull();
    expect(repairContentRejection('Начнём с сегодняшнего дня — хочу отмечать свою тревогу', 'Will you help me start?', 'en')).not.toBeNull();
  });

  test('живая речь без «I» в начале и слова просьбы — приняты', () => {
    expect(repairContentRejection('Мне одиноко, просто побудь рядом', 'Feeling lonely — just stay with me', 'en')).toBeNull();
    expect(repairContentRejection('Хочу разобраться в себе', 'Want to understand myself better', 'en')).toBeNull();
    expect(repairContentRejection('Не могу нормально спать', 'Can’t sleep properly; help me understand why', 'en')).toBeNull();
    // A request to the assistant is an imperative by design — not an order bug.
    expect(repairContentRejection('Посоветуй, что делать, когда накрывает тревога', 'Suggest something to do when anxiety hits', 'en')).toBeNull();
    expect(repairContentRejection('Покажи простую технику', 'Show me a simple technique', 'en')).toBeNull();
    // The same English text is not judged by the English rule in other languages.
    expect(repairContentRejection(QUESTION_LEAF['/quickReplies/fallback/vent']!, 'Start today by tracking my anxiety', 'de')).toBeNull();
  });
});

describe('isOrderChip — слова просьбы к помощнику', () => {
  test('императив в начале — просьба; остальное — слова человека', () => {
    expect(isOrderChip('Посоветуй, что делать, когда накрывает тревога')).toBe(true);
    expect(isOrderChip('ПОСОВЕТУЙ, что делать')).toBe(true);
    expect(isOrderChip('Помоги советом: как прожить боль после утраты?')).toBe(true);
    expect(isOrderChip('Давай отмечать, как складываются отношения')).toBe(true);
    expect(isOrderChip('Расскажи, как ты помогаешь')).toBe(true);
    expect(isOrderChip('Начнём с сегодняшнего дня — хочу отмечать свою тревогу')).toBe(false);
    expect(isOrderChip('Сейчас очень тревожно, хочу рассказать, что на душе')).toBe(false);
    expect(isOrderChip('Хочу просто выговориться')).toBe(false);
    expect(isOrderChip('Буду отмечать, когда бывают панические атаки')).toBe(false);
  });
});
