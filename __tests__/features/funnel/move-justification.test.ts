import { describe, expect, it } from 'vitest'
import { justificationRequired } from '@/features/funnel/utils/move-justification'
import type { LeadStage } from '@/features/funnel/constants'

const need = (from: LeadStage, to: LeadStage, { respondeu = false, temCotacaoAberta = false } = {}) =>
  justificationRequired({ from, to, respondeu, temCotacaoAberta })

describe('justificativa ao mover fora da categorização automática (issue #6)', () => {
  it('Prospecção → Lead: exige sem resposta do cliente; segue direto se ele já respondeu', () => {
    expect(need('prospeccao', 'lead')).toBe(true)
    expect(need('prospeccao', 'lead', { respondeu: true })).toBe(false)
  })

  it('→ Venda quente: exige sem cotação aberta; segue direto com cotação', () => {
    expect(need('prospeccao', 'venda_quente', { respondeu: true })).toBe(true)
    expect(need('lead', 'venda_quente', { respondeu: true })).toBe(true)
    expect(need('lead', 'venda_quente', { temCotacaoAberta: true })).toBe(false)
    expect(need('prospeccao', 'venda_quente', { temCotacaoAberta: true })).toBe(false)
  })

  it('voltar etapa sempre exige, mesmo com resposta e cotação', () => {
    const all = { respondeu: true, temCotacaoAberta: true }
    expect(need('venda_quente', 'lead', all)).toBe(true)
    expect(need('venda_quente', 'prospeccao', all)).toBe(true)
    expect(need('lead', 'prospeccao', all)).toBe(true)
  })

  it('reabrir Convertido ou Perdido exige', () => {
    const all = { respondeu: true, temCotacaoAberta: true }
    expect(need('convertido', 'venda_quente', all)).toBe(true)
    expect(need('convertido', 'lead', all)).toBe(true)
    expect(need('perdido', 'lead', all)).toBe(true)
  })

  it('Convertido, Perdido, Opt-out e reordenar na mesma coluna seguem as regras próprias', () => {
    expect(need('lead', 'convertido')).toBe(false)
    expect(need('venda_quente', 'perdido')).toBe(false)
    expect(need('lead', 'opt_out')).toBe(false)
    expect(need('lead', 'lead')).toBe(false)
  })
})
