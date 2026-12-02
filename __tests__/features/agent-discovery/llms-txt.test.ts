import { describe, expect, it } from 'vitest'
import { buildLlmsTxt } from '@/features/agent-discovery/llms-txt'
import { DEFAULT_LANDING_CONTENT } from '@/features/landing/content'

const ORIGIN = 'https://crm.test'

describe('llms.txt (ZC-73)', () => {
  it('atende aos critérios do Lighthouse: H1, link em Markdown e tamanho mínimo, sem HTML', () => {
    const text = buildLlmsTxt({ origin: ORIGIN, content: DEFAULT_LANDING_CONTENT })
    expect(text.startsWith('# Zaturno CRM\n')).toBe(true)
    expect(/^\s*#\s+.+/m.test(text)).toBe(true)
    expect(/\[.+\]\(.+\)/.test(text)).toBe(true)
    expect(text.length).toBeGreaterThanOrEqual(50)
    expect(text).not.toContain('<')
  })

  it('lista a landing, as 4 páginas dos agentes, os documentos legais e os recursos para desenvolvedores com URL absoluta', () => {
    const text = buildLlmsTxt({ origin: ORIGIN, content: DEFAULT_LANDING_CONTENT })
    for (const path of ['/', '/agente-atendente', '/agente-classificador', '/agente-assistente', '/agente-garimpeiro', '/termos', '/privacidade', '/exclusao-de-dados', '/api/openapi.json', '/api/docs', '/.well-known/ard.json']) {
      expect(text, path).toContain(`](${ORIGIN}${path})`)
    }
    expect(text).not.toContain('](/')
  })

  it('usa os textos de buscadores publicados na integração Landing Page, numa linha só', () => {
    const content = {
      ...DEFAULT_LANDING_CONTENT,
      seo: { ...DEFAULT_LANDING_CONTENT.seo, descricao: 'Descrição publicada\nem duas linhas' },
      agentes: {
        ...DEFAULT_LANDING_CONTENT.agentes,
        garimpeiro: { ...DEFAULT_LANDING_CONTENT.agentes.garimpeiro, rotuloMenu: 'Garimpeiro Novo', seo: { ...DEFAULT_LANDING_CONTENT.agentes.garimpeiro.seo, descricao: 'Acha clientes novos' } },
      },
    }
    const text = buildLlmsTxt({ origin: ORIGIN, content })
    expect(text).toContain('> Descrição publicada em duas linhas')
    expect(text).toContain(`- [Garimpeiro Novo](${ORIGIN}/agente-garimpeiro): Acha clientes novos`)
  })
})
