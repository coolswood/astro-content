/**
 * Chooses the prompt family for a content file by its path.
 *
 * Content is translated with the `text` family by default (articles: length is
 * not bound to the original). Files whose leaves are interface strings (short
 * phrases, placeholders, markup) must go with the `ui` family: length within ±30%,
 * markup and `{name}` placeholders preserved.
 */

import type { PromptKind } from './pipeline.js';

/** Content paths whose leaves are interface strings (prompt family `ui`). */
const UI_CONTENT_PREFIXES = ['main_chat/'];

export function promptKindFor(relPath: string): PromptKind {
  const normalized = relPath.replace(/\\/g, '/');
  return UI_CONTENT_PREFIXES.some((p) => normalized === p || normalized.startsWith(p)) ? 'ui' : 'text';
}
