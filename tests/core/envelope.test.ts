import { describe, it, expect } from 'vitest';
import { base64urlDecode, base64urlEncode, cyrb53, openEnvelope, sealEnvelope } from '../../src/core/envelope';

describe('base64url', () => {
  it('matches known vectors (no padding, url alphabet)', () => {
    expect(base64urlEncode('')).toBe('');
    expect(base64urlEncode('f')).toBe('Zg');
    expect(base64urlEncode('fo')).toBe('Zm8');
    expect(base64urlEncode('foo')).toBe('Zm9v');
    expect(base64urlEncode('>>>???')).toBe('Pj4-Pz8_');
  });
  it('round-trips UTF-8 including emoji and astral characters', () => {
    for (const s of ['', 'plain', 'héllo wörld', '🥔 Spudroot 🌱', '日本語', '𝒳𝒴', '{"a":"🚀👩‍🚀"}']) {
      expect(base64urlDecode(base64urlEncode(s))).toBe(s);
    }
  });
  it('matches a reference encoding for emoji', () => {
    expect(base64urlEncode('🥔 spud ✓')).toBe('8J-llCBzcHVkIOKckw');
  });
  it('decode rejects bad alphabet, bad length and invalid UTF-8', () => {
    expect(base64urlDecode('Zm9v!')).toBeNull();
    expect(base64urlDecode('Z')).toBeNull();
    expect(base64urlDecode('Zm9v=')).toBeNull();
    expect(base64urlDecode('_w')).toBeNull(); // 0xFF alone is not UTF-8
  });
});

describe('cyrb53', () => {
  it('has known vectors (deterministic)', () => {
    expect(cyrb53('')).toBe(3338908027751811);
    expect(cyrb53('a')).toBe(7929297801672961);
    expect(cyrb53('hello world')).toBe(3259054761512980);
    expect(cyrb53('orbit')).toBe(7343533266547269);
  });
});

describe('envelope', () => {
  it('seals and opens', () => {
    const env = sealEnvelope('{"x":"🥔"}');
    expect(env.startsWith('OA1.')).toBe(true);
    expect(env.split('.')).toHaveLength(3);
    expect(openEnvelope(env)).toBe('{"x":"🥔"}');
  });
  it('rejects edited payload, edited checksum, wrong shape', () => {
    const [p, pl, ck] = sealEnvelope('{"x":1}').split('.') as [string, string, string];
    const flipped = (pl[0] === 'A' ? 'B' : 'A') + pl.slice(1);
    expect(openEnvelope(`${p}.${flipped}.${ck}`)).toBeNull();
    expect(openEnvelope(`${p}.${pl}.${ck.slice(0, -1)}${ck.endsWith('0') ? '1' : '0'}`)).toBeNull();
    for (const bad of ['', 'OA1', 'OA1.x', 'OA1.a.b.c', `OA2.${pl}.${ck}`, '!!!!', 'OA1..']) expect(openEnvelope(bad)).toBeNull();
  });
});
