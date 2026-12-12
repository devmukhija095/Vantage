import { describe, expect, it } from 'vitest';
import { sanitizeForVoice } from '../services/voice-sanitizer.js';

describe('sanitizeForVoice', () => {
  it('replaces fenced code blocks and strips URLs for clean spoken TTS output', () => {
    const markdown = [
      '## Angular Signals',
      'Use `computed()` to derive state cleanly.',
      '```ts',
      'const total = computed(() => count() * 2);',
      '```',
      'Read more in [Angular Docs](https://angular.dev/guide/signals) or visit https://github.com/angular/angular.',
    ].join('\n');

    const spoken = sanitizeForVoice(markdown);
    expect(spoken).not.toContain('```');
    expect(spoken).not.toContain('https://');
    expect(spoken).toContain('Check the code snippet on your screen');
    expect(spoken).toContain('Angular Docs');
  });
});
