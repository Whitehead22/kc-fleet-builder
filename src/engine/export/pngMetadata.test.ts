import { describe, expect, it } from 'vitest';
import {
  PNG_META_KEY_COMMENT,
  PNG_META_KEY_DECKBUILDER,
  PNG_META_KEY_SIMULATOR,
  embedPngTextChunks,
  extractPngTextChunks,
  isValidPngSignature,
} from './pngMetadata';

// Minimal valid 1x1 transparent PNG (67 bytes)
const MINIMAL_1X1_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

describe('pngMetadata', () => {
  it('embeds and extracts Simulator JSON, DeckBuilder JSON, and UTF-8 comments cleanly before IEND', () => {
    const simulatorPayload = JSON.stringify({
      numSims: 1000,
      fleetF: {
        formation: 1,
        ships: [{ masterId: 911, name: '大和改二', LVL: 99, equips: [{ masterId: 9, improve: 10 }] }],
      },
      nodes: [{ label: 'Boss (S)', formationOverride: 4, doNB: true }],
    });
    const deckBuilderPayload = JSON.stringify({
      version: 4,
      hqlv: 120,
      f1: { s1: { id: 911, lv: 99, luck: 50, items: { i1: { id: 9, rf: 10, mas: 0 } } } },
    });

    const enriched = embedPngTextChunks(MINIMAL_1X1_PNG, {
      [PNG_META_KEY_SIMULATOR]: simulatorPayload,
      [PNG_META_KEY_DECKBUILDER]: deckBuilderPayload,
      [PNG_META_KEY_COMMENT]: 'KC Fleet Builder — World 5-5 (大和改二 Touch)',
    });

    expect(isValidPngSignature(enriched)).toBe(true);
    expect(enriched.length).toBeGreaterThan(MINIMAL_1X1_PNG.length);

    // Final 12 bytes must still be the IEND chunk
    const tail = enriched.subarray(enriched.length - 12);
    expect(Array.from(tail)).toEqual([
      0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
    ]);

    const extracted = extractPngTextChunks(enriched);
    expect(extracted[PNG_META_KEY_SIMULATOR]).toBe(simulatorPayload);
    expect(extracted[PNG_META_KEY_DECKBUILDER]).toBe(deckBuilderPayload);
    expect(extracted[PNG_META_KEY_COMMENT]).toContain('大和改二');
    expect(JSON.parse(extracted[PNG_META_KEY_SIMULATOR]!)).toMatchObject({
      numSims: 1000,
      fleetF: { formation: 1 },
    });
  });

  it('rejects non-PNG buffers cleanly', () => {
    const invalid = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(isValidPngSignature(invalid)).toBe(false);
    expect(() => embedPngTextChunks(invalid, { test: 'value' })).toThrow(/Invalid PNG/);
    expect(() => extractPngTextChunks(invalid)).toThrow(/Invalid PNG/);
  });
});
