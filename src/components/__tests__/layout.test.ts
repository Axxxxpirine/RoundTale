import { swapSeats, trackerLayout } from '../game/trackerLayout';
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
  it('uses both sides of the table with no empty seat', () => {
    expect([2, 3, 4, 5, 6, 7, 8].map((players) => {
      const { top, bottom } = trackerLayout(400, 780, players);
      return [top, bottom];
    })).toEqual([[1, 1], [2, 1], [2, 2], [3, 2], [3, 3], [4, 3], [4, 4]]);
  });

  it('uses the long edge for five or more players on a narrow phone', () => {
    expect(trackerLayout(390, 756, 4).sideways).toBe(false);
    expect(trackerLayout(390, 756, 5)).toMatchObject({ sideways: true, tableWidth: 756, tableHeight: 390 });
    expect(trackerLayout(756, 390, 8).sideways).toBe(false);
    expect(trackerLayout(744, 1069, 8).sideways).toBe(false);
  });

  it('reserves the toolbar, both control rows and the life buttons inside the safe area', () => {
    for (const [width, height] of [[375, 647], [647, 375], [390, 755], [744, 1069], [1312, 1032]] as const) {
      for (let players = 2; players <= 8; players++) {
        const layout = trackerLayout(width, height, players);
        expect(layout.cardWidth).toBeGreaterThanOrEqual(154);
        expect(layout.cardHeight - 2 * layout.edge - 2).toBeGreaterThanOrEqual(44);
        expect(2 * (layout.inset + layout.cardHeight + layout.gap) + 44).toBe(layout.tableHeight);
      }
    }
  });

  it('swaps only the two local positions, ignoring cancelled drops', () => {
    const ids = ['1', '2', '3', '4', '5'];
    expect(swapSeats(ids, '1', '5')).toEqual(['5', '2', '3', '4', '1']);
    expect(swapSeats(ids, '2', 'missing')).toBe(ids);
    expect(ids[0]).toBe('1');
  });
});
