// src/pages/api/[lang]/[test].json.ts
import { getLangStaticPaths } from '@/lib/getLangStaticPaths';
import type { APIRoute } from 'astro';
import fs from 'fs/promises';
import path from 'path';

export const prerender = true;

export const getStaticPaths = getLangStaticPaths;

export const GET: APIRoute = async ({ params }) => {
  const lang = params.lang!;

  try {
    const data = JSON.parse(
      await fs.readFile(
        path.resolve(`src/i18n/${lang}/tests/eat.json`),
        'utf-8',
      ),
    );

    const en = JSON.parse(
      await fs.readFile(path.resolve(`src/i18n/en/tests/eat.json`), 'utf-8'),
    );

    const constants = JSON.parse(
      await fs.readFile(
        path.resolve(`src/i18n/${lang}/tests/constants.json`),
        'utf-8',
      ),
    );

    // Ключ EAT-26: всегда 3, обычно 2, часто 1, иногда/редко/никогда 0;
    // последний вопрос обратный: иногда 1, редко 2, никогда 3, остальные 0.
    // Ответы с 0 баллов объединены: приложение подсвечивает выбор по баллу,
    // и при одинаковых баллах выделялось бы сразу несколько кнопок.
    const options = [
      { t: data.variants.always, s: 3 },
      { t: data.variants.usually, s: 2 },
      { t: data.variants.often, s: 1 },
      { t: data.variants.sometimes_or_less, s: 0 },
    ];
    const reversedOptions = [
      { t: data.variants.often_or_always, s: 0 },
      { t: data.variants.sometimes, s: 1 },
      { t: data.variants.seldom, s: 2 },
      { t: data.variants.never, s: 3 },
    ];

    const output = {
      title: constants.eat,
      steps: data.steps.map((key: string, i: number) => ({
        g: key,
        v: data.steps.length - 1 === i ? reversedOptions : options,
      })),
      result: [
        {
          text: data.result.low.text,
          title: data.result.low.title,
          rangeBefore: 19,
        },
        {
          text: data.result.high.text,
          title: data.result.high.title,
          rangeBefore: 78,
        },
      ],
      steps_description: Object.values(data.steps_description ?? {}),
      description: {
        text: data.description.text,
        sourceLink: 'https://en.wikipedia.org/wiki/Eating_Attitudes_Test',
      },
      recommends: {
        activities: [
          'dfdzsWz4nJ',
          'DzseWuFv2t',
          'kdzYJ4njVJ',
          'lsafnanS3sf',
          'lsvnnDSnsdl',
          'naslSLnadfl',
        ],
      },
      instagram: data.instagram || en.instagram,
    };

    return new Response(JSON.stringify(output), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error(
      `Error generating src/pages/api/mindhealth/[lang]/tests/eat.json.ts:`,
      err,
    );
    throw new Error(
      `Failed to generate src/pages/api/mindhealth/[lang]/tests/eat.json.ts: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
};
