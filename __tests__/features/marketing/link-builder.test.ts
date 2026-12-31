import { describe, expect, it } from 'vitest'
import { buildCampaignLink } from '@/features/marketing/links/builder'
import { LINK_FIELDS, LINK_MACROS, LINK_PLATFORMS, LINK_PRESETS } from '@/features/marketing/links/constants'
import { linkSchema } from '@/features/marketing/links/schemas'

const base = { destino: 'https://acme.com.br/oferta', plataforma: 'manual' as const }

describe('gerador de links', () => {
  it('preserva os parâmetros existentes, a codificação deles e o fragmento', () => {
    expect(buildCampaignLink({ ...base, destino: 'https://acme.com.br/oferta?cor=azul%20claro&ref=a+b&vazio=#precos', origem: 'jornal' })).toBe('https://acme.com.br/oferta?cor=azul%20claro&ref=a+b&vazio=&utm_source=jornal#precos')
  })

  it('substitui só os parâmetros preenchidos, sem duplicar', () => {
    const link = buildCampaignLink({ ...base, destino: 'https://acme.com.br/?utm_source=velha&utm_medium=email&utm_source=outra', origem: 'nova', meio: ' ' })
    expect(link).toBe('https://acme.com.br/?utm_medium=email&utm_source=nova')
  })

  it('codifica o texto e mantém a sintaxe das macros', () => {
    expect(buildCampaignLink({ ...base, plataforma: 'meta', campanha: 'Verão & {{campaign.name}}' })).toBe('https://acme.com.br/oferta?utm_campaign=Ver%C3%A3o%20%26%20{{campaign.name}}')
    expect(buildCampaignLink({ ...base, plataforma: 'google', campanhaId: '{campaignid}' })).toContain('utm_id={campaignid}')
    expect(buildCampaignLink({ ...base, campanha: '{texto}' })).toContain('utm_campaign=%7Btexto%7D')
  })

  it('recusa macro que a plataforma não documenta e destino inseguro', () => {
    const valid = (input: object) => linkSchema.safeParse({ ...base, ...input }).success
    expect(valid({ plataforma: 'google', campanha: '{campaignname}' })).toBe(false)
    expect(valid({ plataforma: 'google', campanha: '{{campaign.name}}' })).toBe(false)
    expect(valid({ plataforma: 'meta', campanha: '{{campaign.name}}' })).toBe(true)
    for (const destino of ['acme.com.br', 'javascript:alert(1)', 'https://user:senha@acme.com.br', '']) expect(valid({ destino }), destino).toBe(false)
  })

  it('os preenchimentos iniciais só usam macros da própria plataforma', () => {
    for (const platform of LINK_PLATFORMS) {
      const known = LINK_MACROS[platform].map((macro) => macro.valor)
      for (const field of LINK_FIELDS) if (LINK_PRESETS[platform][field].includes('{')) expect(known).toContain(LINK_PRESETS[platform][field])
    }
  })
})
