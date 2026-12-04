import { describe, expect, it } from 'vitest';
import { detectInputLanguage } from '@shared/input-language';
import { buildSystemPrompt } from '../src/main/ai/system-prompt';

describe('input language', () => {
  it.each([
    ['Chào!', 'vi'],
    ['Được rồi 😊', 'vi'],
    ['Chúc buổi sáng tốt lành.'.normalize('NFD'), 'vi'],
    ['cam on', 'vi'],
    ['Giup minh voi', 'vi'],
    ['Hello, can you help?', 'en'],
    ['The café is open.', 'en'],
    ['Please turn it on.', 'en'],
    ['Giải thích this sentence nhé.'.normalize('NFD'), 'mixed'],
    ['Hello! Bạn khoẻ không?', 'mixed'],
    ['1234 😊', 'unknown'],
    ['こんにちは', 'unknown'],
    ['TypeScript', 'unknown'],
  ])('recognises %s as %s', (text, expected) => {
    expect(detectInputLanguage(text)).toBe(expected);
  });

  it('uses only fixed instructions derived from the latest turn', () => {
    const prompt = buildSystemPrompt('auto', 'en-US', 'Bạn khỏe không UNIQUE_CONTENT');
    expect(prompt).toContain('Reply in Vietnamese');
    expect(prompt).not.toContain('UNIQUE_CONTENT');
    expect(buildSystemPrompt('auto', 'vi-VN', 'Please help')).toContain('Hãy trả lời bằng tiếng Anh');
    expect(buildSystemPrompt('auto', 'en-US', 'Please giúp mình')).toContain('mixes Vietnamese and English');
    expect(buildSystemPrompt('en-US', 'vi-VN', 'Xin chào')).toContain('Always answer in English');
  });
});
