import { describe, expect, it } from 'vitest'
import { AVAILABLE_THEME_MODES, resolveThemeMode, themeModeAttributes } from '@/lib/theme/preference'

describe('tema de cada pessoa (cookie lido no servidor)', () => {
  it('sem escolha ou com valor inválido, vale o Padrão', () => {
    expect(resolveThemeMode(undefined)).toBe('default')
    expect(resolveThemeMode('roxo')).toBe('default')
  })

  it('respeita a escolha disponível', () => {
    expect(resolveThemeMode('light')).toBe('light')
    expect(resolveThemeMode('default')).toBe('default')
  })

  it('Escuro fica indisponível até as telas estarem no DS (#191): vira o Padrão', () => {
    expect(AVAILABLE_THEME_MODES).not.toContain('dark')
    expect(resolveThemeMode('dark')).toBe('default')
  })

  it('Padrão e Claro abrem com o conteúdo claro; o atributo vai pronto para o <html>', () => {
    expect(themeModeAttributes('default')).toEqual({ 'data-theme-mode': 'default', 'data-theme': 'light', style: { colorScheme: 'light' } })
    expect(themeModeAttributes('light')['data-theme']).toBe('light')
    expect(themeModeAttributes('dark')['data-theme']).toBe('dark')
  })
})
