/** @vitest-environment happy-dom */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/products/hooks/useProducts', () => ({
  useProductOptions: () => ({ data: [{ id: 'p1', nome: 'Pneu 295', sku: '443664', imagemUrl: null, ativo: true, preco: 10 }], isLoading: false, isFetching: false }),
}))

import { ProductPurchaseRules } from '@/features/campaigns/components/wizard/purchase/ProductPurchaseRules'
import { purchaseRuleSummary, segmentSummary } from '@/features/campaigns/utils/segment-summary'
import type { PurchaseRuleInput } from '@/features/campaigns/schemas'

afterEach(cleanup)

describe('editor do filtro "Compra de produtos"', () => {
  it('adicionar regra começa em Comprou, "Produtos da campanha" e 12 meses', () => {
    const onChange = vi.fn()
    render(<ProductPurchaseRules value={undefined} onChange={onChange} historico={{ disponivel: true, configurada: true, motivo: null }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar regra de compra' }))
    expect(onChange).toHaveBeenCalledWith([{ tipo: 'comprou', produtos: { atalho: 'campanha' }, periodoMeses: 12, quantidadeMinima: null }])
  })

  it('a mínima só aparece em Comprou; trocar para Não comprou limpa a mínima', () => {
    const onChange = vi.fn()
    const rule: PurchaseRuleInput = { tipo: 'comprou', produtos: { productIds: ['p1'] }, periodoMeses: 6, quantidadeMinima: 10 }
    const { rerender } = render(<ProductPurchaseRules value={[rule]} onChange={onChange} historico={{ disponivel: true, configurada: true, motivo: null }} />)
    expect(screen.getByLabelText('Quantidade mínima (opcional)')).toBeTruthy()
    expect(screen.getByText('Pneu 295')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Não comprou' }))
    expect(onChange).toHaveBeenLastCalledWith([{ ...rule, tipo: 'nao_comprou', quantidadeMinima: null }])
    rerender(<ProductPurchaseRules value={[{ ...rule, tipo: 'nao_comprou', quantidadeMinima: null }]} onChange={onChange} historico={{ disponivel: true, configurada: true, motivo: null }} />)
    expect(screen.queryByLabelText('Quantidade mínima (opcional)')).toBeNull()
  })

  it('sem histórico de compras: desabilitado com o motivo; regras gravadas podem ser removidas', () => {
    const onChange = vi.fn()
    render(<ProductPurchaseRules value={[{ tipo: 'comprou', produtos: { atalho: 'campanha' }, periodoMeses: 12 }]} onChange={onChange} historico={{ disponivel: false, configurada: false, motivo: 'Configure o histórico de compras em Fontes de dados.' }} />)
    expect(screen.getByText(/Indisponível: Configure o histórico de compras em Fontes de dados\./)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Adicionar regra de compra' }).hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Remover a regra 1' }))
    expect(onChange).toHaveBeenCalledWith(undefined)
  })
})

describe('resumo do segmento com as regras de compra', () => {
  it('descreve cada regra em pt-BR', () => {
    expect(purchaseRuleSummary({ tipo: 'comprou', produtos: { productIds: ['p1', 'p2'] }, periodoMeses: 6, quantidadeMinima: 10 })).toBe('Comprou 2 produtos em 6 meses (mín. 10 de algum)')
    expect(purchaseRuleSummary({ tipo: 'comprou', produtos: { productIds: ['p1'] }, periodoMeses: 3, quantidadeMinima: 4 }, () => 'Pneu 295')).toBe('Comprou Pneu 295 em 3 meses (mín. 4)')
    expect(purchaseRuleSummary({ tipo: 'nao_comprou', produtos: { atalho: 'campanha' }, periodoMeses: 24 })).toBe('Não comprou os produtos da campanha em 24 meses')
    expect(segmentSummary({ filiais: 'todas', filtros: { compraProdutos: [{ tipo: 'comprou', produtos: { atalho: 'campanha' }, periodoMeses: 12 }] } })).toBe('Todas as filiais · Comprou os produtos da campanha em 12 meses')
  })
})
