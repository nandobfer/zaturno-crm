import { describe, expect, it } from 'vitest'
import { THEME_MODES, themeModeAttributes, themeModeScript } from '@nandobfer/integracoes/tema'
import { legacyThemeModeScript, resolveStoredThemeMode, themeModeAppearance, themeModeColorScheme, themeModeStorageKey } from '@/lib/zaturno/theme-mode'

/** Modo de cada pessoa (ZC-79): só Claro e Escuro, pela lib; o antigo "Padrão" guardado vira o Claro. */

type Storage = { value: string | null; cookie: string }

/** Roda os scripts do `<head>` com um localStorage e um cookie falsos; devolve o modo aplicado no <html>. */
function runScripts(scripts: string, stored: Storage) {
  const root = { dataset: {} as Record<string, string>, style: {} as Record<string, string> }
  const localStorage = { getItem: () => stored.value, setItem: (_key: string, value: string) => void (stored.value = value) }
  const document = {
    documentElement: root,
    get cookie() {
      return stored.cookie
    },
    set cookie(value: string) {
      stored.cookie = value.split(';')[0]!
    },
  }
  new Function('localStorage', 'document', scripts)(localStorage, document)
  return root.dataset.themeMode
}

describe('tema de cada pessoa (cookie lido no servidor)', () => {
  it('só existem Claro e Escuro', () => {
    expect(THEME_MODES).toEqual(['light', 'dark'])
    expect(themeModeStorageKey).toBe('sp-theme-mode')
  })

  it('sem escolha ou com valor inválido, vale o Escuro', () => {
    expect(resolveStoredThemeMode(undefined)).toBe('dark')
    expect(resolveStoredThemeMode('roxo')).toBe('dark')
    expect(resolveStoredThemeMode('')).toBe('dark')
  })

  it('migração: quem tinha Padrão ou Claro abre no Claro; Escuro continua Escuro', () => {
    expect(resolveStoredThemeMode('default')).toBe('light')
    expect(resolveStoredThemeMode('light')).toBe('light')
    expect(resolveStoredThemeMode('dark')).toBe('dark')
  })

  it('o atributo vai pronto para o <html>', () => {
    expect(themeModeAttributes(resolveStoredThemeMode('default'))).toEqual({ 'data-theme-mode': 'light', 'data-theme': 'light', style: { colorScheme: 'light' } })
    expect(themeModeAttributes('dark')).toEqual({ 'data-theme-mode': 'dark', 'data-theme': 'dark', style: { colorScheme: 'dark' } })
  })

  it('Claro tem a barra e o menu na marca (o visual do antigo Padrão); Escuro, escuros', () => {
    expect(themeModeAppearance).toEqual({ light: 'brand', dark: 'dark' })
    expect(themeModeColorScheme).toEqual({ light: 'light', dark: 'dark' })
  })
})

describe('regravação do antigo "Padrão" neste navegador', () => {
  it('Padrão guardado vira Claro no localStorage e no cookie', () => {
    const stored = { value: 'default', cookie: 'sp-theme-mode=default' }
    runScripts(legacyThemeModeScript(), stored)
    expect(stored).toEqual({ value: 'light', cookie: 'sp-theme-mode=light' })
  })

  it('cookie com Padrão (sem localStorage) também é regravado', () => {
    const stored = { value: null, cookie: 'outro=1; sp-theme-mode=default' }
    runScripts(legacyThemeModeScript(), stored)
    expect(stored).toEqual({ value: 'light', cookie: 'sp-theme-mode=light' })
  })

  it('Claro, Escuro ou nada guardado: não mexe em nada', () => {
    for (const value of ['light', 'dark', null]) {
      const stored = { value, cookie: value ? `sp-theme-mode=${value}` : '' }
      runScripts(legacyThemeModeScript(), stored)
      expect(stored).toEqual({ value, cookie: value ? `sp-theme-mode=${value}` : '' })
    }
  })

  it('antes do script da lib (página offline): Padrão abre no Claro, e sem escolha fica o que o HTML trouxe', () => {
    const scripts = legacyThemeModeScript(themeModeStorageKey) + themeModeScript(themeModeStorageKey)
    expect(runScripts(scripts, { value: 'default', cookie: '' })).toBe('light')
    expect(runScripts(scripts, { value: 'light', cookie: '' })).toBe('light')
    expect(runScripts(scripts, { value: 'dark', cookie: '' })).toBe('dark')
    expect(runScripts(scripts, { value: null, cookie: '' })).toBeUndefined()
  })
})
