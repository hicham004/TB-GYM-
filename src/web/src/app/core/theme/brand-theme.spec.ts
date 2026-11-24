import { describe, expect, it } from 'vitest';
import {
  BRAND_PRESETS,
  brandTokens,
  DARK_INK,
  DARK_SURFACES,
  safeBrand,
  TB_GYM_BRAND,
} from './brand-theme';
import { contrast } from './color';

describe('coach brand tokens', () => {
  it('matches the CSS defaults before the theme store starts', () => {
    expect(brandTokens(TB_GYM_BRAND)).toEqual({
      '--tb-brand': '#153d33',
      '--tb-brand-strong': '#112d26',
      '--tb-on-brand': '#ffffff',
      '--tb-on-brand-soft': '#dae0de',
      '--tb-on-brand-muted': '#abb9b6',
      '--tb-accent': '#d9ed94',
      '--tb-on-accent': '#11201b',
      '--tb-accent-bright': '#d9ed94',
      '--tb-night': '#0c1e19',
    });
  });

  it('keeps every prototype brand readable on the brand, accent and dark surfaces', () => {
    for (const preset of BRAND_PRESETS) {
      const tokens = brandTokens(preset);
      const brand = tokens['--tb-brand'];
      const accent = tokens['--tb-accent'];
      const bright = tokens['--tb-accent-bright'];

      expect(contrast(brand, tokens['--tb-on-brand']), preset.id).toBeGreaterThanOrEqual(7);
      expect(contrast(brand, tokens['--tb-on-brand-muted']), preset.id).toBeGreaterThanOrEqual(4.5);
      expect(contrast(accent, tokens['--tb-on-accent']), preset.id).toBeGreaterThanOrEqual(4.5);
      for (const surface of [brand, tokens['--tb-night'], ...DARK_SURFACES]) {
        expect(contrast(bright, surface), `${preset.id} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  /**
   * The client's dock draws on the night ground in the space's own tones (UI plan R7.1b, §5 M0): its
   * labels and the failed frame's words 4.5:1, its marks (the current place's bar, the unread dot, the
   * drawings' accent parts) 3:1, the coach's initials 4.5:1 on their disc. True by arithmetic, not by
   * a rule in the code, so pinned here for the four looks and two own-colour brands, the worst pair
   * there is and black with white.
   */
  it('keeps the client dock’s labels and marks readable on the night ground', () => {
    const brands = [
      ...BRAND_PRESETS.map((preset) => ({ id: preset.id, colors: preset })),
      { id: 'own #425f55 with #f90398', colors: { brand: '#425f55', accent: '#f90398' } },
      { id: 'own #000000 with #ffffff', colors: { brand: '#000000', accent: '#ffffff' } },
    ];
    for (const { id, colors } of brands) {
      const tokens = brandTokens(colors);
      const night = tokens['--tb-night'];
      expect(contrast(night, tokens['--tb-on-brand']), id).toBeGreaterThanOrEqual(4.5);
      expect(contrast(night, tokens['--tb-on-brand-muted']), id).toBeGreaterThanOrEqual(4.5);
      expect(contrast(night, tokens['--tb-accent']), id).toBeGreaterThanOrEqual(3);
      expect(
        contrast(tokens['--tb-on-brand-soft'], tokens['--tb-brand']),
        id,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('adjusts extreme custom colours and rejects values outside six-digit hex', () => {
    for (const colors of [
      { brand: '#ffffff', accent: '#000000' },
      { brand: '#ffff00', accent: '#ff0000' },
    ]) {
      const tokens = brandTokens(colors);
      expect(contrast(tokens['--tb-brand'], '#ffffff')).toBeGreaterThanOrEqual(7);
      expect(contrast(tokens['--tb-accent'], DARK_INK)).toBeGreaterThanOrEqual(4.5);
    }
    expect(safeBrand({ brand: 'red', accent: '#d9ed94' })).toEqual(TB_GYM_BRAND);
    expect(safeBrand({ brand: '#153d33', accent: 'url(x)' })).toEqual(TB_GYM_BRAND);
  });
});
