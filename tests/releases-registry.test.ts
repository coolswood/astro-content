import { describe, test, expect } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Реестр релизов (src/i18n/<lang>/releases.json) парсит mindhealth-server
 * (routes/base/releases.go): дубль версии = репорт «releases registry:
 * duplicate version …» в оба контура на каждый процесс сервера. Дубли сюда
 * заносили релиз-заметочные PR (ar/fr/id/ko/pl, GlitchTip #4179–#4181,
 * 28.10.2026). Тест ломает сборку до того, как дубли уедут в прод.
 */

const i18nDir = join(import.meta.dir, '..', 'src', 'i18n');

const langs = readdirSync(i18nDir).filter(
  (lang) => existsSync(join(i18nDir, lang, 'releases.json')),
);

describe('releases registry (src/i18n/<lang>/releases.json)', () => {
  test('файл реестра существует для каждого языка', () => {
    expect(langs.length).toBeGreaterThanOrEqual(19);
  });

  for (const lang of langs) {
    describe(lang, () => {
      const raw = readFileSync(join(i18nDir, lang, 'releases.json'), 'utf8');
      const data: unknown = JSON.parse(raw);

      test('корень — массив записей', () => {
        expect(Array.isArray(data)).toBe(true);
      });

      const entries = (data as Array<Record<string, unknown>>).filter(
        (entry) => typeof entry === 'object' && entry !== null,
      );

      test('у каждой записи есть version (semver) и builds (массив)', () => {
        for (const entry of entries) {
          expect(typeof entry['version']).toBe('string');
          expect(String(entry['version'])).toMatch(/^\d+\.\d+\.\d+$/);
          expect(Array.isArray(entry['builds'])).toBe(true);
        }
      });

      // `notes` is optional (most entries have no key), but when present it
      // must be an array: the parity test below counts any non-array as 0
      // notes, so a string next to a ru entry without notes would pass
      // unnoticed — and the server skips a wrong-typed `notes` silently, so
      // the release would show no «what's new» in that language.
      // Every element must be a string: the server drops a non-string one
      // silently (`if s, ok := n.(string)`), so the note is lost without an
      // error, while the parity test counts it as a note — `[null]` next to a
      // ru entry with one note passes both checks.
      test('у каждой записи notes — массив строк, если поле присутствует', () => {
        for (const entry of entries) {
          if ('notes' in entry) {
            const notes = entry['notes'];
            expect(Array.isArray(notes)).toBe(true);
            for (const note of notes as unknown[]) {
              expect(typeof note).toBe('string');
            }
          }
        }
      });

      test('версии уникальны — дубль роняет парсер сервера', () => {
        const versions = entries.map((entry) => String(entry['version']));
        const dupes = versions.filter(
          (version, index) => versions.indexOf(version) !== index,
        );
        expect(dupes).toEqual([]);
      });

      // The registry is language-independent: every locale must map the same
      // builds to the same versions as ru, or «what's new» is not found for
      // the missing builds (10 entries were lost in 7 locales before 2026-12-20).
      // ru is the reference itself: compared with itself, the check passes
      // even with a release missing — so it is not run for ru.
      if (lang !== 'ru') {
        // ...and the same versions must carry notes — or «what's new» is shown
        // for the wrong release (5 locales: notes of 5.15.0 and 5.14.7 sat on
        // the neighbouring versions).
        // Notes are compared by count only: a note is a plain translated
        // string, and the registry has no note ids shared across locales, so
        // notes cannot be matched to ru by content. Swapping the notes of two
        // versions with an equal count is not detected.
        // The order is compared on purpose — the lists are not sorted before
        // comparing. The translation pipeline and the structure checks pair a
        // locale with ru by array index (flattenLeaves numbers array items as
        // /<i>), so a locale file reordered against ru would pair the notes
        // of different releases. The server sorts the registry itself; the
        // order is needed by this repo's tooling, not at runtime.
        test('тот же набор версий, builds, число заметок и порядок, что в ru', () => {
          const ru = JSON.parse(
            readFileSync(join(i18nDir, 'ru', 'releases.json'), 'utf8'),
          ) as Array<Record<string, unknown>>;
          const shape = (list: Array<Record<string, unknown>>) =>
            list.map((entry) => [
              entry['version'],
              entry['builds'],
              Array.isArray(entry['notes']) ? entry['notes'].length : 0,
            ]);
          expect(shape(entries)).toEqual(shape(ru));
        });
      }
    });
  }
});
