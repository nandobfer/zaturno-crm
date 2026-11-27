/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../../helpers/framer-motion'
import type { PricingTableDto, RealCostDto, SpendLimitStateDto, SpendOverviewDto } from '@/features/whatsapp/costs/types'

const mocks = vi.hoisted(() => ({ pricing: vi.fn(), savePricing: vi.fn(), saveLimit: vi.fn(), banner: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/whatsapp/costs/hooks/useMetaPricing', () => ({ useMetaPricing: () => mocks.pricing(), useSaveMetaPricing: () => ({ mutateAsync: mocks.savePricing, isPending: false }) }))
vi.mock('@/features/whatsapp/costs/hooks/useWhatsAppCosts', () => ({
  useSaveSpendLimit: () => ({ mutateAsync: mocks.saveLimit, isPending: false }),
  useCostBanner: () => mocks.banner(),
  whatsAppCostKeys: { banner: () => ['b'] },
}))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: vi.fn() }))
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }))

import { MetaPricingCard } from '@/features/integrations/components/meta/MetaPricingCard'
import { SpendLimitDialog } from '@/features/settings/components/whatsapp/costs/SpendLimitDialog'
import { CostTotals } from '@/features/settings/components/whatsapp/costs/CostTotals'
import { WhatsAppCostBanner } from '@/features/company-plan/components/WhatsAppCostBanner'
import { CostLimitsCard } from '@/features/settings/components/whatsapp/costs/CostLimitsCard'
import { CostReconciliationNote } from '@/features/settings/components/whatsapp/costs/CostReconciliationNote'

const row = (item: string, rotulo: string, valor: number | null) => ({ item, rotulo, conhecida: true, valor, vigenteDesde: valor === null ? null : '2026-01-01T03:00:00.000Z', proximas: [], historico: [] })
const TABLE: PricingTableDto = { pais: 'BR', moeda: 'BRL', linhas: [row('MARKETING', 'Marketing', 0.35), row('UTILITY', 'Utilidade', null)], franquia: row('franquia_servico', 'Franquia', 1000) }

const limitState = (over: Partial<SpendLimitStateDto> = {}): SpendLimitStateDto => ({ escopo: 'empresa', numeroId: null, numeroTitulo: null, consumo: 120, limites: { plano: null, empresa: null, numero: null }, vigente: null, percent: null, nivel: 'ok', atingido: false, excedido: 0, aoAtingir: 'so_avisar', acaoEfetiva: 'so_avisar', ...over })
const OVERVIEW: SpendOverviewDto = { ciclo: { inicio: '2026-11-01T12:00:00.000Z', fim: '2026-12-01T12:00:00.000Z' }, plano: { nome: 'Lua', limite: null }, empresa: limitState(), numeros: [], consumoPorNumero: { n1: 30 }, limiares: { aviso: 80, critico: 100 } }

beforeEach(() => {
  mocks.pricing.mockReturnValue({ data: TABLE, isLoading: false, isError: false, refetch: vi.fn() })
  mocks.savePricing.mockResolvedValue(TABLE)
  mocks.saveLimit.mockResolvedValue({ acimaDoConsumo: false })
  window.localStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('integração Meta › Custos (ZC-45)', () => {
  it('categoria sem preço mostra "Sem preço definido"; salvar pede confirmação com as mudanças', async () => {
    render(<MetaPricingCard readOnly={false} />)
    expect(screen.getByTestId('meta-price-UTILITY').textContent).toContain('Sem preço definido')
    const save = screen.getByRole('button', { name: 'Salvar preços' })
    expect(save.hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByLabelText('Mensagens grátis por número/mês'), { target: { value: '500' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar preços' }))
    expect(await screen.findByText('Salvar os preços por mensagem?')).toBeTruthy()
    expect(mocks.savePricing).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: 'Salvar preços' }).at(-1)!)
    await waitFor(() => expect(mocks.savePricing).toHaveBeenCalledWith({ linhas: [expect.objectContaining({ item: 'franquia_servico', valor: 500 })] }))
  })

  it('sem integrations.meta.edit: somente leitura, sem campos nem salvar', () => {
    render(<MetaPricingCard readOnly />)
    expect(screen.queryByRole('button', { name: 'Salvar preços' })).toBeNull()
    expect(screen.queryByLabelText('Vigência a partir de')).toBeNull()
  })
})

describe('custos da empresa (ZC-45)', () => {
  it('estimado e custo real sempre lado a lado, inclusive com erro do real', () => {
    render(<CostTotals estimado={{ custo: 12.5, cobraveis: 3, gratuitas: 2, aConfirmar: 0, semPreco: 1 }} real={{ data: undefined, loading: false, error: true, fetching: false, onRetry: vi.fn() }} />)
    expect(screen.getByTestId('estimated-cost-block').textContent).toContain('3 mensagens cobráveis · 2 gratuitas')
    expect(screen.getByTestId('real-cost-block').textContent).toContain('Não foi possível consultar a Meta agora')
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeTruthy()
    expect(screen.getByText('Totais parciais: 1 mensagem sem preço definido')).toBeTruthy()
  })

  it('"Definir limite mensal": Número só com número escolhido; aviso quando o valor já foi ultrapassado; 4 opções ao atingir', async () => {
    const { unmount } = render(<SpendLimitDialog open onOpenChange={vi.fn()} overview={OVERVIEW} numero={null} numeroConsumo={0} />)
    expect(screen.getByRole('radio', { name: 'Escolha um número no filtro para definir o limite dele' }).hasAttribute('disabled')).toBe(true)
    for (const label of ['Só avisar', 'Pausar campanhas', 'Bloquear templates', 'Bloquear todos os envios']) expect(screen.getByRole('radio', { name: label })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Limite mensal (R$)'), { target: { value: '10000' } })
    expect(await screen.findByText('Este valor já foi ultrapassado neste mês.')).toBeTruthy()
    unmount()
    render(<SpendLimitDialog open onOpenChange={vi.fn()} overview={OVERVIEW} numero={{ id: 'n1', titulo: 'Loja' }} numeroConsumo={30} />)
    expect(screen.getByRole('radio', { name: 'Número Loja' }).hasAttribute('disabled')).toBe(false)
  })
})

describe('revisão ZC-45: limites com o filtro, diálogo estável e consequência (F2–F4)', () => {
  const withNumbers: SpendOverviewDto = {
    ...OVERVIEW,
    empresa: limitState({ consumo: 120, limites: { plano: null, empresa: 500, numero: null }, vigente: { valor: 500, origem: 'empresa' }, percent: 24 }),
    numeros: [limitState({ escopo: 'numero', numeroId: 'n2', numeroTitulo: 'Filial B', consumo: 10, limites: { plano: null, empresa: 500, numero: 20 } })],
    consumoPorNumero: { n1: 30, n2: 10 },
  }

  it('com número no filtro, o card mostra o total da empresa e só o número escolhido, mesmo sem limite próprio', () => {
    render(<CostLimitsCard overview={withNumbers} canEdit={false} numero={{ id: 'n1', titulo: 'Loja' }} />)
    expect(screen.getByTestId('spend-limit-empresa')).toBeTruthy()
    const bar = screen.getByTestId('spend-limit-n1')
    expect(bar.textContent).toContain('R$\u00a030,00 neste número')
    const progress = screen.getByRole('progressbar', { name: 'Número Loja' })
    expect(progress.getAttribute('aria-valuenow')).toBe('24')
    expect(progress.getAttribute('aria-valuetext')).toBe('Total da empresa: R$\u00a0120,00 / R$\u00a0500,00 (24%)')
    expect(bar.textContent).toContain('Limite da empresa: R$\u00a0500,00')
    expect(bar.textContent).toContain('Sem limite próprio: valem os limites do plano e da empresa')
    expect(screen.queryByTestId('spend-limit-n2')).toBeNull()
  })

  it('sem filtro, mostra os números com limite', () => {
    render(<CostLimitsCard overview={withNumbers} canEdit={false} numero={null} />)
    expect(screen.getByTestId('spend-limit-n2')).toBeTruthy()
    expect(screen.queryByTestId('spend-limit-n1')).toBeNull()
  })

  it('o diálogo não perde o que foi digitado quando o consumo é refeito', () => {
    const numero = { id: 'a'.repeat(24), titulo: 'Loja' }
    const { rerender } = render(<SpendLimitDialog open onOpenChange={vi.fn()} overview={OVERVIEW} numero={numero} numeroConsumo={0} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Número Loja' }))
    fireEvent.change(screen.getByLabelText('Limite mensal (R$)'), { target: { value: '77' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Bloquear templates' }))
    rerender(<SpendLimitDialog open onOpenChange={vi.fn()} overview={{ ...OVERVIEW, empresa: limitState({ consumo: 121 }) }} numero={numero} numeroConsumo={1} />)
    expect(screen.getByRole('radio', { name: 'Número Loja' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('radio', { name: 'Bloquear templates' }).getAttribute('aria-checked')).toBe('true')
    expect((screen.getByLabelText('Limite mensal (R$)') as HTMLInputElement).value).toContain('77')
  })

  it('valor já ultrapassado com ação que bloqueia: mostra a consequência; em "Só avisar" não', async () => {
    render(<SpendLimitDialog open onOpenChange={vi.fn()} overview={OVERVIEW} numero={null} numeroConsumo={0} />)
    fireEvent.change(screen.getByLabelText('Limite mensal (R$)'), { target: { value: '100' } })
    expect(await screen.findByText('Este valor já foi ultrapassado neste mês.')).toBeTruthy()
    expect(screen.queryByTestId('spend-limit-consequence')).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Bloquear todos os envios' }))
    expect((await screen.findByTestId('spend-limit-consequence')).textContent).toBe('Todos os envios de WhatsApp da empresa, exceto reações, serão bloqueados assim que você salvar.')
    fireEvent.click(screen.getByRole('radio', { name: 'Pausar campanhas' }))
    expect(screen.getByTestId('spend-limit-consequence').textContent).toBe('Novos disparos de campanhas da empresa serão recusados. As campanhas em andamento serão pausadas na próxima tentativa de envio.')
  })
})

describe('conciliação com o custo real na Meta (ZC-62)', () => {
  const real = (over: Partial<RealCostDto> = {}): RealCostDto => ({
    disponivel: true,
    custo: 1.04,
    moeda: 'BRL',
    motivo: null,
    avisos: [],
    parcial: false,
    compartilhado: false,
    consultadoEm: '2026-11-27T01:55:00.000Z',
    conciliacao: {
      foraDoRegistro: { mensagens: 5, custo: 1.0351 },
      naoCobradas: { mensagens: 1 },
      porCategoria: [{ chave: 'MARKETING', rotulo: 'Marketing', mensagens: 4, custo: 0.9651 }, { chave: 'UTILITY', rotulo: 'Utilidade', mensagens: 2, custo: 0.07 }],
      registroDesde: '2026-11-25T17:35:31.338Z',
    },
    ...over,
  })

  it('explica em texto o que a Meta cobrou fora do registro e o que estimou sem cobrança, com o real por categoria', () => {
    render(<CostReconciliationNote real={real()} />)
    const block = screen.getByTestId('cost-reconciliation')
    expect(block.textContent).toContain('R$\u00a01,04 do custo na Meta vem de 5 mensagens que o Zaturno não contabilizou: enviadas antes do registro (25/11/2026), por fora do Zaturno (celular, outro sistema) ou sem confirmação de entrega.')
    expect(block.textContent).toContain('A Meta não cobrou 1 mensagem que o Zaturno estimou como cobrável (por exemplo, número de teste da Meta).')
    expect(block.textContent).toContain('Custo real na Meta por categoria')
    expect(block.textContent).toContain('Utilidade')
  })

  it('sem diferença não mostra as notas; sem custo real não mostra nada', () => {
    const { unmount } = render(<CostReconciliationNote real={real({ conciliacao: { foraDoRegistro: { mensagens: 0, custo: 0 }, naoCobradas: { mensagens: 0 }, porCategoria: [], registroDesde: null } })} />)
    expect(screen.queryByTestId('cost-reconciliation')).toBeNull()
    unmount()
    render(<CostReconciliationNote real={real({ disponivel: false, custo: null, motivo: 'x', conciliacao: null })} />)
    expect(screen.queryByTestId('cost-reconciliation')).toBeNull()
  })

  it('texto livre sem cobrança informada aparece "a confirmar", não como gratuita', () => {
    render(<CostTotals estimado={{ custo: 0.3217, cobraveis: 1, gratuitas: 0, aConfirmar: 24, semPreco: 0 }} real={{ data: real(), loading: false, error: false, fetching: false, onRetry: vi.fn() }} />)
    expect(screen.getByTestId('estimated-cost-block').textContent).toContain('1 mensagem cobrável · 0 gratuitas · 24 a confirmar')
  })
})

describe('faixa de custo no topo (ZC-45)', () => {
  it('mostra o texto e "Ver custos"; fechada some e volta ao subir de faixa', () => {
    mocks.banner.mockReturnValue({ data: { nivel: 'aviso', percent: 85 } })
    const { rerender } = render(<WhatsAppCostBanner />)
    expect(screen.getByTestId('whatsapp-cost-banner').textContent).toContain('O gasto com WhatsApp chegou a 85% do limite mensal')
    expect(screen.getByRole('link', { name: 'Ver custos' }).getAttribute('href')).toBe('/acme/configuracoes/whatsapp/custos')
    fireEvent.click(screen.getByRole('button', { name: 'Fechar o aviso de custo do WhatsApp' }))
    expect(screen.queryByTestId('whatsapp-cost-banner')).toBeNull()
    mocks.banner.mockReturnValue({ data: { nivel: 'atingido', percent: 100 } })
    rerender(<WhatsAppCostBanner />)
    expect(screen.getByTestId('whatsapp-cost-banner').textContent).toContain('O limite mensal de gasto com WhatsApp foi atingido')
  })
})
