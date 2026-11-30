/** @vitest-environment happy-dom */
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'

/**
 * Troca do logo por CSS (`ZaturnoLogo tone="auto"`, crm.css): as regras de `.zt-logo-light`/`.zt-logo-dark` são
 * aplicadas de verdade (estilo calculado, não só a classe) em cada combinação de tema, barra e empresa.
 */
const crm = readFileSync('src/styles/zaturno/crm.css', 'utf8')
const LOGO_RULES = crm.slice(crm.indexOf('.zt-logo-dark {'))

type Scenario = { mode: 'light' | 'dark'; inCompany: boolean; inTopbar: boolean }

function mount({ mode, inCompany, inTopbar }: Scenario) {
  const root = document.documentElement
  root.dataset.themeMode = mode
  root.dataset.theme = mode
  const style = document.createElement('style')
  style.textContent = LOGO_RULES
  document.head.appendChild(style)
  const logos = '<img class="zt-logo-light" data-testid="light"><img class="zt-logo-dark" data-testid="dark">'
  const place = inTopbar ? `<header class="crm-topbar">${logos}</header>` : `<div>${logos}</div>`
  document.body.innerHTML = inCompany ? `<div data-brand="empresa">${place}</div>` : place
  const visible = (id: string) => getComputedStyle(document.querySelector(`[data-testid=${id}]`)!).display !== 'none'
  return { light: visible('light'), dark: visible('dark') }
}

afterEach(() => {
  document.head.innerHTML = ''
  document.body.innerHTML = ''
})

describe('troca do logo da plataforma por CSS', () => {
  it('o bloco de regras existe em crm.css', () => {
    expect(LOGO_RULES.length).toBeGreaterThan(100)
    expect(LOGO_RULES).toContain('[data-theme-mode="light"] [data-brand="empresa"] .crm-topbar .zt-logo-light')
  })

  it('ZC-79: só Claro e Escuro; nenhuma regra do antigo Padrão sobra no CSS', () => {
    expect(crm).not.toContain('data-theme-mode="default"')
  })

  // ZC-79: o Claro é o visual do antigo Padrão (barra no painel verde fora de um CRM).
  const cases: Array<[string, Scenario, 'light' | 'dark']> = [
    ['Claro, barra do hub/administração (painel verde): logo claro', { mode: 'light', inCompany: false, inTopbar: true }, 'dark'],
    ['Claro, barra dentro de um CRM (barra branca): logo para fundo claro', { mode: 'light', inCompany: true, inTopbar: true }, 'light'],
    ['Claro, fora da barra (conteúdo claro): logo para fundo claro', { mode: 'light', inCompany: false, inTopbar: false }, 'light'],
    ['Escuro, barra do hub: logo claro', { mode: 'dark', inCompany: false, inTopbar: true }, 'dark'],
    ['Escuro, barra dentro de um CRM: logo claro', { mode: 'dark', inCompany: true, inTopbar: true }, 'dark'],
  ]

  for (const [name, scenario, expected] of cases) {
    it(`${name}: só um logo aparece`, () => {
      const shown = mount(scenario)
      expect(shown[expected], `${expected} visível`).toBe(true)
      expect(shown[expected === 'light' ? 'dark' : 'light'], 'o outro oculto').toBe(false)
    })
  }
})
