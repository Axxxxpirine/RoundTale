import { cardGap, trackerLayout } from '../game/trackerLayout';
import { bannerLayout, pageLayout } from '../ui/layout';
import { makeTheme } from '../../theme/tokens';

describe('window layout', () => {
  it('keeps narrow windows and large type in one column', () => {
    for (const [width, height, scale] of [[390, 844, 1], [600, 500, 1], [1366, 1024, 1.5]] as const) {
      expect(pageLayout(width, height, scale)).toMatchObject({
        sidebar: false, splitHistory: false, twoColumns: false,
      });
    }
  });

  it('reserves the sidebar for wide landscape windows', () => {
    expect(pageLayout(1024, 1366, 1)).toMatchObject({ sidebar: false, splitHistory: false, twoColumns: true });
    expect(pageLayout(1133, 744, 1)).toMatchObject({ sidebar: false, splitHistory: true, compactDashboard: true });
    expect(pageLayout(1376, 1032, 1)).toMatchObject({ sidebar: true, sidebarWidth: 208, splitHistory: true, compactDashboard: false });
    expect(pageLayout(1376, 490, 1)).toMatchObject({ sidebar: false, splitHistory: false, twoColumns: false });
    for (const width of [1179, 1180, 1200, 1366]) {
      const { sidebarWidth, splitHistory } = pageLayout(width, 744, 1);
      expect(splitHistory).toBe(true);
      expect(width - sidebarWidth).toBeGreaterThanOrEqual(960);
    }
  });

  it('reserves an adaptive banner only in safe, usable windows', () => {
    expect(bannerLayout(319.99, 600)).toBeNull();
    expect(bannerLayout(700, 499)).toBeNull();
    expect(bannerLayout(320, 568)).toEqual({ width: 320, minHeight: 50 });
    expect(bannerLayout(1133.5, 744)).toEqual({ width: 1133, minHeight: 90 });
  });
});

function luminance(hex: string) {
  const channel = (index: number) => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return channel(1) * 0.2126 + channel(3) * 0.7152 + channel(5) * 0.0722;
}

function contrast(foreground: string, background: string) {
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe('theme contrast', () => {
  for (const scheme of ['dark', 'light'] as const) {
    for (const highContrast of [false, true]) {
      it(`keeps text and button labels legible in ${scheme} mode, increased contrast ${highContrast}`, () => {
        const colors = makeTheme(scheme, highContrast).colors;
        for (const background of [colors.background, colors.surface, colors.atlas]) {
          expect(contrast(colors.lineStrong, background)).toBeGreaterThanOrEqual(3);
          for (const foreground of [colors.text, colors.textMuted, colors.coral, colors.success, colors.error]) {
            expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
          }
        }
        for (const fill of [colors.coral, colors.coralPressed, colors.error]) {
          expect(contrast(colors.actionText, fill)).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }
});

describe('table layout', () => {
  it('stacks two players in portrait and pairs them in landscape', () => {
    expect(trackerLayout(680, 1133, 2, 1).columns).toBe(1);
    expect(trackerLayout(1069, 744, 2, 1).columns).toBe(2);
  });

  it('balances rows on wide screens and preserves phone controls', () => {
    expect([2, 3, 4, 5, 6, 7, 8].map((count) => trackerLayout(1312, 1032, count, 1).columns))
      .toEqual([2, 3, 2, 3, 3, 4, 4]);
    expect(trackerLayout(320, 800, 4, 1)).toMatchObject({ columns: 2, cardWidth: 154, lifeSize: 52 });
    expect(trackerLayout(350, 844, 4, 1.4).columns).toBe(1);
    expect(trackerLayout(280, 568, 2, 1).columns).toBe(1);
  });

  it('fits every row within the measured content, including intermediate window widths', () => {
    for (const size of [280, 320, 353, 534, 600, 680, 756, 968, 1069, 1312]) {
      for (const scale of [1, 1.4]) {
        for (let players = 2; players <= 8; players++) {
          const { columns, cardWidth } = trackerLayout(size, 1032, players, scale);
          expect(columns * cardWidth + (columns - 1) * cardGap).toBeLessThanOrEqual(size);
          expect(cardWidth).toBeGreaterThanOrEqual(154);
        }
      }
    }
  });
});
