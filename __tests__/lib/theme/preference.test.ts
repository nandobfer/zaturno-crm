import { describe, expect, it } from 'vitest'
import { AVAILABLE_THEME_MODES, resolveThemeMode, themeModeAttributes } from '@/lib/theme/preference'
import { themeModeScript } from '@/lib/zaturno/theme-mode'

describe('tema de cada pessoa (cookie lido no servidor)', () => {
  it('sem escolha ou com valor inválido, vale o Escuro', () => {
    expect(resolveThemeMode(undefined)).toBe('dark')
    expect(resolveThemeMode('roxo')).toBe('dark')
    expect(resolveThemeMode('')).toBe('dark')
  })

  it('respeita a escolha: Padrão, Claro e Escuro', () => {
    expect(AVAILABLE_THEME_MODES).toEqual(['default', 'light', 'dark'])
    expect(resolveThemeMode('light')).toBe('light')
    expect(resolveThemeMode('default')).toBe('default')
    expect(resolveThemeMode('dark')).toBe('dark')
  })

  it('Padrão e Claro abrem com o conteúdo claro; o atributo vai pronto para o <html>', () => {
    expect(themeModeAttributes('default')).toEqual({ 'data-theme-mode': 'default', 'data-theme': 'light', style: { colorScheme: 'light' } })
    expect(themeModeAttributes('light')['data-theme']).toBe('light')
    expect(themeModeAttributes('dark')).toEqual({ 'data-theme-mode': 'dark', 'data-theme': 'dark', style: { colorScheme: 'dark' } })
  })

  it('o script do <head> também cai no Escuro sem escolha guardada', () => {
    const root = { dataset: {} as Record<string, string>, style: {} as Record<string, string> }
    const run = (stored: string | null) => {
      root.dataset = {}
      new Function('localStorage', 'document', themeModeScript())({ getItem: () => stored }, { documentElement: root })
      return root.dataset.themeMode
    }
    expect(run(null)).toBe('dark')
    expect(run('roxo')).toBe('dark')
    expect(run('light')).toBe('light')
    expect(run('default')).toBe('default')
  })
})
