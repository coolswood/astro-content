import { describe, test, expect } from 'bun:test';
import { promptKindFor } from '../scripts/lib/prompt-kind.js';

/**
 * Prompt families by content path: everything under main_chat/ is app interface
 * text (`ui` family: length within ±30%, placeholders), the rest is articles
 * (`text` family). The prefix boundary is strict: `main_chatx/` must not fall
 * under `main_chat/`.
 */

describe('promptKindFor', () => {
  test('файлы main_chat переводятся семейством ui', () => {
    expect(promptKindFor('main_chat/welcome.json')).toBe('ui');
    expect(promptKindFor('main_chat/x/y.json')).toBe('ui');
  });

  test('префикс main_chat/ не ловит похожие пути', () => {
    expect(promptKindFor('main_chatx/a.json')).toBe('text');
    expect(promptKindFor('tests/test-list.json')).toBe('text');
    expect(promptKindFor('story/base/start.json')).toBe('text');
    expect(promptKindFor('common.json')).toBe('text');
  });

  test('обратные слэши (Windows-разделители) нормализуются', () => {
    expect(promptKindFor('main_chat\\welcome.json')).toBe('ui');
    expect(promptKindFor('story\\base\\start.json')).toBe('text');
  });
});
