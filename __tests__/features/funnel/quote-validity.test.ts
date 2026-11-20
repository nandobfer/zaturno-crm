import { describe, expect, it } from 'vitest'
import { EMPTY_WINDOW, offerWindowOf } from '@/features/funnel/utils/offer-window'
import { agentQuoteDays, quoteValidityLine } from '@/features/funnel/utils/quote-validity'

const DAY = 24 * 60 * 60 * 1000
const NOW = new Date('2026-10-19T13:00:00Z')
const window = (fimEmMs: number) => offerWindowOf([{ itemId: 'i1', descricao: 'Meteor', ofertaNome: 'Semana', fim: new Date(NOW.getTime() + fimEmMs), encerrada: false }])

describe('prazo da cotação enviada pelo agente', () => {
  it('vale o configurado; passando do fim da oferta, o máximo que cabe; menos de 1 dia, sem prazo', () => {
    expect(agentQuoteDays(window(10 * DAY), 7, NOW)).toBe(7)
    expect(agentQuoteDays(window(3 * DAY + 3_600_000), 10, NOW)).toBe(3)
    expect(agentQuoteDays(window(3_600_000), 10, NOW)).toBeNull()
    expect(agentQuoteDays(EMPTY_WINDOW, null, NOW)).toBeNull()
  })

  it('linha de validade: prazo, fim das ofertas ou nada', () => {
    expect(quoteValidityLine(3, NOW, EMPTY_WINDOW).texto).toBe('Válida até 22/10/2026')
    expect(quoteValidityLine(null, NOW, window(3 * DAY)).texto).toBe('Preços de oferta válidos até 22/10/2026')
    expect(quoteValidityLine(null, NOW, EMPTY_WINDOW)).toEqual({ texto: null, validaAte: null })
  })
})
