import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { companyThemeCss } from '@/lib/companies/theme'

const css = readFileSync('src/app/globals.css', 'utf8')
const crm = readFileSync('src/styles/zaturno/crm.css', 'utf8')

function block(source: string, name: string): string {
  const start = source.indexOf(`${name} {`)
  expect(start).toBeGreaterThanOrEqual(0)
  let depth = 0
  for (let i = source.indexOf('{', start); i < source.length; i++) {
    if (source[i] === '{') depth++
    if (source[i] === '}' && --depth === 0) return source.slice(start, i)
  }
  return ''
}

describe('regressão: a marca da empresa precisa sobrescrever as cores (globals.css)', () => {
  const MARCA = ['primary', 'primary-foreground', 'ring', 'sidebar', 'sidebar-foreground', 'sidebar-primary', 'sidebar-primary-foreground', 'background', 'foreground', 'border']

  it('tokens com var(--x) ficam em @theme inline (senão são resolvidos uma vez no :root)', () => {
    const inline = block(css, '@theme inline')
    for (const token of MARCA) expect(inline).toContain(`--color-${token}: var(--${token});`)
  })

  it('nenhum token dependente de variável ficou no @theme normal', () => {
    const plain = css.slice(css.indexOf('@theme {'))
    const plainBlock = plain.slice(0, plain.indexOf('@keyframes'))
    expect(plainBlock).not.toMatch(/--color-[a-z-]+:\s*var\(/)
  })

  it('a ponte do shadcn é redeclarada em [data-brand] e [data-theme] (marca e tema de um trecho)', () => {
    const bridge = block(crm, ':root,\n[data-brand],\n[data-theme]')
    expect(bridge).toContain('--primary: var(--sp-background-brand-bold);')
    expect(bridge).toContain('--ring: var(--sp-border-focused);')
  })

  it('o <html> sai com a paleta da plataforma e o modo escuro segue data-theme', () => {
    expect(crm).toContain('[data-brand="zaturno"]')
    expect(readFileSync('src/styles/zaturno/tokens/tailwind.css', 'utf8')).toContain('@custom-variant dark (&:where([data-theme="dark"]')
    expect(css).not.toMatch(/@variant dark/)
  })
})

describe('companyThemeCss (marca no <html>)', () => {
  it('gera os valores de marca da cor cadastrada', () => {
    const out = companyThemeCss({ primaria: '#16A34A' })
    expect(out.startsWith(':root[data-brand] {')).toBe(true)
    expect(out).toContain('--sp-brand-bold-light:')
    expect(out).toContain('--sp-brand-bold-dark:')
  })

  it('cor inválida não gera regra (fica a paleta da plataforma)', () => {
    expect(companyThemeCss({ primaria: 'vermelho' })).toBe('')
  })

  it('nunca injeta texto arbitrário', () => {
    const out = companyThemeCss({ primaria: '#000000}body{display:none' })
    expect(out).not.toContain('display')
  })
})
