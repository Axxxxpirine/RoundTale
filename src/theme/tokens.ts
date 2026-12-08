import type { ColorSchemeName } from 'react-native';

export type Theme = ReturnType<typeof makeTheme>;

export function makeTheme(colorScheme: ColorSchemeName, highContrast = false) {
  const dark = colorScheme !== 'light';
  if (highContrast) {
    return {
      dark,
      colors: dark
        ? {
            background: '#000000', surface: '#141416', atlas: '#1C1C1E', text: '#FFFFFF', textMuted: '#D1D1D6',
            coral: '#FF7068', coralPressed: '#FF8B84', teal: '#FFFFFF', sage: '#72E596', success: '#72E596', line: '#636366', lineStrong: '#AEAEB2',
            error: '#FF8178', scrim: 'rgba(0,0,0,0.78)', actionText: '#171719',
          }
        : {
            background: '#FFFFFF', surface: '#F2F2F2', atlas: '#E8E8E8', text: '#000000', textMuted: '#3A3A3C',
            coral: '#A92722', coralPressed: '#841E1A', teal: '#000000', sage: '#1C6E35', success: '#1C6E35', line: '#8E8E93', lineStrong: '#48484A',
            error: '#981B16', scrim: 'rgba(0,0,0,0.62)', actionText: '#FFFFFF',
          },
      spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, huge: 48 },
      radii: { sm: 10, md: 14, lg: 16, round: 999 },
      typography: { display: 'System', timer: 'System', body: 'System', mono: 'System' },
    } as const;
  }
  return {
    dark,
    colors: dark
      ? {
          background: '#0B0C0F',
          surface: '#1A1B1F',
          atlas: '#24252A',
          text: '#F5F5F7',
          textMuted: '#A1A1AA',
          coral: '#FF6B61',
          coralPressed: '#FF8982',
          teal: '#F5F5F7',
          sage: '#58CC78',
          success: '#58CC78',
          line: '#34353B',
          lineStrong: '#64666F',
          error: '#FF6961',
          scrim: 'rgba(0,0,0,0.64)',
          actionText: '#171719',
        }
      : {
          background: '#F7F7F5',
          surface: '#FFFFFF',
          atlas: '#ECECE9',
          text: '#111214',
          textMuted: '#62636A',
          coral: '#C63D35',
          coralPressed: '#A42E28',
          teal: '#111214',
          sage: '#287B42',
          success: '#287B42',
          line: '#DDDCD8',
          lineStrong: '#9B9B96',
          error: '#B4231C',
          scrim: 'rgba(11,12,15,0.48)',
          actionText: '#FFFFFF',
        },
    spacing: {
      xs: 4,
      sm: 8,
      md: 12,
      lg: 16,
      xl: 24,
      xxl: 32,
      huge: 48,
    },
    radii: {
      sm: 10,
      md: 14,
      lg: 16,
      round: 999,
    },
    typography: {
      display: 'System',
      timer: 'System',
      body: 'System',
      mono: 'System',
    },
  } as const;
}
