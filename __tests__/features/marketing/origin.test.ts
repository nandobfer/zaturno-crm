import { describe, expect, it } from 'vitest'
import { classifyReferral } from '@/features/marketing/utils/origin'

const ad = { sourceType: 'ad', titulo: 'Promo', sourceId: 'ad-1', ctwaClid: 'c1' }

describe('classifyReferral', () => {
  it('anúncio com a conta conferida é identificado; publicação nunca vira anúncio, nem com id de clique', () => {
    expect(classifyReferral(ad, { contaConfirmada: true })).toBe('anuncio_whatsapp')
    expect(classifyReferral({ ...ad, sourceType: 'post', ctwaClid: null }, { contaConfirmada: true })).toBe('publicacao')
    expect(classifyReferral({ ...ad, sourceType: 'post' }, { contaConfirmada: true })).toBe('nao_confirmada')
  })

  it('conta receptora ausente ou diferente da cadastrada não confirma o anúncio', () => {
    expect(classifyReferral(ad, { contaConfirmada: false })).toBe('nao_confirmada')
  })

  it('número compartilhado: anunciante não confirmado', () => {
    expect(classifyReferral(ad, { compartilhado: true, contaConfirmada: true })).toBe('anunciante_nao_confirmado')
  })
})
