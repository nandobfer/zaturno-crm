/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({
  perms: new Set<string>(),
  overview: vi.fn(),
  catalog: vi.fn(),
  realtime: vi.fn(),
  billing: vi.fn(),
  checkoutReturn: vi.fn(),
  search: new URLSearchParams(),
  cancel: vi.fn(),
  seatsCancel: vi.fn(),
  portal: vi.fn(),
  checkout: vi.fn(),
  seatsCheckout: vi.fn(),
}))

const mutation = (fn: ReturnType<typeof vi.fn>) => ({ mutate: fn, mutateAsync: fn, isPending: false, variables: undefined })

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/link', () => ({ default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.perms.has(key) }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/company-plan/hooks/useCompanyPlan', () => ({ useCompanyPlanOverview: () => mocks.overview(), useCompanyPlanCatalog: () => mocks.catalog() }))
vi.mock('@/features/company-plan/hooks/useCompanyPlanRealtime', () => ({ useCompanyPlanRealtime: mocks.realtime }))
vi.mock('@/features/layout/components/PageHeader', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }))
vi.mock('next/navigation', () => ({ useSearchParams: () => mocks.search }))
// Número animado: no teste vale o valor final (o mock do framer-motion não anima).
vi.mock('@/components/motion/AnimatedNumber', () => ({
  AnimatedNumber: ({ value, formatter }: { value: number; formatter: (v: number) => string }) => <span>{formatter(value)}</span>,
}))
vi.mock('@/features/billing/hooks/useBilling', () => ({
  useBillingState: () => mocks.billing(),
  useCheckoutReturn: () => mocks.checkoutReturn(),
  useSubscriptionCancel: () => mutation(mocks.cancel),
  useSeatsCancel: () => mutation(mocks.seatsCancel),
  usePaymentPortal: () => mutation(mocks.portal),
  usePlanCheckout: () => mutation(mocks.checkout),
  useSeatsCheckout: () => mutation(mocks.seatsCheckout),
  usePlanChange: () => mutation(vi.fn()),
  useSaveBillingData: () => mutation(vi.fn()),
}))

import { MyPlanView } from '@/features/company-plan/components/MyPlanView'
import { PlanCatalogView } from '@/features/company-plan/components/PlanCatalogView'

const plano = {
  id: 'terra',
  nome: 'Terra',
  publico: 'Para equipes pequenas',
  precoMensal: 50,
  precoAnualMensal: 45,
  precoAnualTotal: 540,
  beneficios: [{ rotulo: 'Até 10 clientes', feature: 'clientes', valor: 10 }],
  destaque: false,
}
const uso = [
  { feature: 'usuarios', label: 'Usuários incluídos', limite: 4, usado: 2, janela: null },
  { feature: 'clientes', label: 'Clientes cadastrados', limite: 10, usado: 10, janela: null },
  { feature: 'filiais', label: 'Filiais', limite: null, usado: 3, janela: null },
  { feature: 'cotacoes_mes', label: 'Cotações por mês', limite: 10, usado: 8, janela: { inicio: '2026-11-01T15:00:00.000Z', fim: '2026-12-01T15:00:00.000Z' } },
  { feature: 'campanhas_mes', label: 'Campanhas por mês', limite: 0, usado: 0, janela: { inicio: '2026-11-01T15:00:00.000Z', fim: '2026-12-01T15:00:00.000Z' } },
  { feature: 'destinatarios_mes', label: 'Destinatários de campanhas por mês', limite: 100, usado: 10, janela: { inicio: '2026-11-01T15:00:00.000Z', fim: '2026-12-01T15:00:00.000Z' } },
  { feature: 'agente_conversas_mes', label: 'Agente Vendedor: conversas por mês', limite: 50, usado: 1, janela: { inicio: '2026-11-01T15:00:00.000Z', fim: '2026-12-01T15:00:00.000Z' } },
  { feature: 'agente_conversas_dia', label: 'Agente Vendedor: conversas por dia', limite: 5, usado: 1, janela: { inicio: '2026-11-22T15:00:00.000Z', fim: '2026-11-23T15:00:00.000Z' } },
]
const overview = (over: Record<string, unknown> = {}) => ({
  plano,
  escolhidoId: 'terra',
  cobranca: 'mensal',
  ciclo: { inicio: '2026-11-01T15:00:00.000Z', fim: '2026-12-01T15:00:00.000Z' },
  descontinuadoAte: null,
  vagaAdicional: 30,
  usuariosIncluidos: 4,
  vagasAtivas: 0,
  uso,
  limiares: { alerta: 80, critico: 95 },
  ...over,
})
const ok = (data: unknown) => ({ data, isLoading: false, isError: false, refetch: vi.fn() })

const billing = (over: Record<string, unknown> = {}) => ({ disponivel: true, podeGerenciar: true, assinatura: null, encerramento: null, vagas: [], dadosCobranca: null, sobreposto: false, ...over })
const sub = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  tipo: 'plano',
  planoId: 'terra',
  planoNome: 'Terra',
  ciclo: 'mensal',
  quantidade: 1,
  valorCentavos: 5000,
  precoUnitarioCentavos: 5000,
  estado: 'ativa',
  periodoInicio: '2026-11-05T15:00:00.000Z',
  periodoFim: '2026-12-05T15:00:00.000Z',
  proximaCobranca: '2026-12-05T15:00:00.000Z',
  cancelamentoAgendadoPara: null,
  podeDesfazer: false,
  acessoAte: null,
  causa: null,
  trocaPendente: null,
  ...over,
})

beforeEach(() => {
  mocks.perms = new Set(['company_plan.view', 'company_plan.manage'])
  mocks.overview.mockReturnValue(ok(overview()))
  mocks.billing.mockReturnValue(ok(billing()))
  mocks.checkoutReturn.mockReturnValue(ok({ status: 'processando', tipo: 'plano', url: null }))
  mocks.search = new URLSearchParams()
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Meu plano (ZC-12)', () => {
  it('card do plano: nome, para quem serve, preço, cobrança, ciclo e "Alterar plano" para a página de planos', () => {
    render(<MyPlanView />)
    const card = within(screen.getByTestId('plan-summary'))
    expect(card.getByText('Terra')).toBeTruthy()
    expect(card.getByText('Para equipes pequenas')).toBeTruthy()
    expect(card.getByText('R$ 50/mês')).toBeTruthy()
    expect(card.getByText('Mensal')).toBeTruthy()
    expect(card.getByText('Ciclo atual: 01/11 a 01/12')).toBeTruthy()
    expect(card.getByRole('link', { name: 'Alterar plano' }).getAttribute('href')).toBe('/acme/meu-plano/planos')
  })

  it('anual: preço por mês no anual e o total; descontinuado: o aviso com a data', () => {
    mocks.overview.mockReturnValue(ok(overview({ cobranca: 'anual', descontinuadoAte: '2026-12-15T15:00:00.000Z' })))
    render(<MyPlanView />)
    const card = within(screen.getByTestId('plan-summary'))
    expect(card.getByText('Anual')).toBeTruthy()
    expect(card.getByText('R$ 45/mês (R$ 540 por ano)')).toBeTruthy()
    expect(card.getByText('Este plano foi descontinuado e vale até 15/12/2026. Escolha outro plano.')).toBeTruthy()
  })

  it('recursos: barra nas cores dos limiares, "Ilimitado" só com o uso, indisponível com 0 e a janela de 24 h do dia', () => {
    render(<MyPlanView />)
    expect(screen.getByTestId('plan-usage-clientes').getAttribute('data-level')).toBe('critico')
    expect(screen.getByTestId('plan-usage-cotacoes_mes').getAttribute('data-level')).toBe('alerta')
    expect(screen.getByTestId('plan-usage-usuarios').getAttribute('data-level')).toBe('ok')
    const unlimited = within(screen.getByTestId('plan-usage-filiais'))
    expect(unlimited.getByText('3 · Ilimitado')).toBeTruthy()
    expect(unlimited.queryByRole('progressbar')).toBeNull()
    expect(within(screen.getByTestId('plan-usage-campanhas_mes')).getByText('Indisponível no seu plano')).toBeTruthy()
    expect(within(screen.getByTestId('plan-usage-clientes')).getByRole('progressbar').getAttribute('aria-valuetext')).toBe('10 / 10')
    expect(within(screen.getByTestId('plan-usage-agente_conversas_dia')).getByText('Janela atual: 22/11 às 12:00 a 23/11 às 12:00')).toBeTruthy()
  })

  it('bloco Usuários (ZC-23): preço por vaga, quantidade com total e "Contratar vagas" ativo, sem "Em desenvolvimento"; sem permissão, só leitura', () => {
    render(<MyPlanView />)
    const seats = within(screen.getByTestId('plan-seats'))
    expect(seats.getByTestId('plan-seats-summary').textContent).toBe('2 usuários de 4 incluídos')
    expect(seats.getByText('Vaga adicional: R$ 30,00 por usuário/mês')).toBeTruthy()
    expect(seats.getByRole('button', { name: 'Contratar vagas' }).hasAttribute('disabled')).toBe(false)
    expect(seats.queryByText('Em desenvolvimento')).toBeNull()
    fireEvent.change(seats.getByLabelText('Quantidade de vagas'), { target: { value: '3' } })
    expect(seats.getByText('R$ 90,00')).toBeTruthy()
    fireEvent.click(seats.getByRole('button', { name: 'Contratar vagas' }))
    expect(mocks.seatsCheckout).toHaveBeenCalledWith({ quantidade: 3, precoCentavos: 3000 })
    cleanup()
    mocks.perms = new Set(['company_plan.view'])
    render(<MyPlanView />)
    expect(screen.queryByRole('link', { name: 'Alterar plano' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Contratar vagas' })).toBeNull()
  })

  it('bloco Usuários (ZC-23): "+ K vagas adicionais", blocos com preço contratado e situação, cancelar e manter', () => {
    mocks.overview.mockReturnValue(ok(overview({ vagasAtivas: 5 })))
    mocks.billing.mockReturnValue(
      ok(billing({ vagas: [sub({ id: 'b1', tipo: 'vagas', quantidade: 2, precoUnitarioCentavos: 2500, valorCentavos: 5000 }), sub({ id: 'b2', tipo: 'vagas', quantidade: 3, precoUnitarioCentavos: 3000, valorCentavos: 9000, cancelamentoAgendadoPara: '2026-12-05T15:00:00.000Z', podeDesfazer: true })] })),
    )
    render(<MyPlanView />)
    const seats = within(screen.getByTestId('plan-seats'))
    expect(seats.getByTestId('plan-seats-summary').textContent).toBe('2 usuários de 4 incluídos + 5 vagas adicionais')
    const [b1, b2] = seats.getAllByTestId('seat-block')
    expect(b1!.textContent).toContain('2 vagas · R$ 25,00 por vaga/mês')
    expect(b1!.textContent).toContain('Ativo')
    expect(b2!.textContent).toContain('3 vagas saem em 05/12/2026')
    expect(seats.getByText(/Os blocos mantêm o preço da contratação/)).toBeTruthy()
    fireEvent.click(within(b1!).getByRole('button', { name: 'Cancelar no fim do período' }))
    expect(mocks.seatsCancel).toHaveBeenCalledWith({ id: 'b1', agendar: true })
    fireEvent.click(within(b2!).getByRole('button', { name: 'Manter vagas' }))
    expect(mocks.seatsCancel).toHaveBeenCalledWith({ id: 'b2', agendar: false })
  })

  it('plano sem preço de vaga ou pagamento indisponível: só a contagem (ZC-23)', () => {
    mocks.overview.mockReturnValue(ok(overview({ vagaAdicional: null })))
    render(<MyPlanView />)
    expect(screen.queryByTestId('seats-purchase')).toBeNull()
    cleanup()
    mocks.billing.mockReturnValue(ok(billing({ disponivel: false })))
    render(<MyPlanView />)
    expect(screen.queryByTestId('seats-purchase')).toBeNull()
  })

  it('assinatura (ZC-23): ciclo e próxima cobrança vêm dela; avisos de retentativa, troca e sobreposição; cancelar com o texto da especificação', async () => {
    mocks.billing.mockReturnValue(
      ok(billing({ sobreposto: true, assinatura: sub({ estado: 'em_retentativa', trocaPendente: { planoId: 'sol', planoNome: 'Sol', vigenteEm: '2026-12-05T15:00:00.000Z' } }), vagas: [sub({ id: 'b1', tipo: 'vagas', quantidade: 2 })] })),
    )
    render(<MyPlanView />)
    const card = within(screen.getByTestId('plan-summary'))
    expect(card.getByText('Ciclo atual: 05/11 a 05/12')).toBeTruthy()
    expect(card.getByTestId('plan-next-charge').textContent).toBe('Próxima cobrança: 05/12/2026')
    const notices = screen.getByTestId('billing-notices').textContent
    expect(notices).toContain('Não conseguimos cobrar o cartão. Atualize o cartão em Gerenciar pagamento.')
    expect(notices).toContain('Troca para Sol agendada para 05/12/2026')
    expect(notices).toContain('Plano definido pela administração; cobrança: Terra')
    fireEvent.click(card.getByRole('button', { name: 'Gerenciar pagamento' }))
    expect(mocks.portal).toHaveBeenCalledWith('s1')
    fireEvent.click(card.getByRole('button', { name: 'Cancelar assinatura' }))
    expect(
      await screen.findByText('Sua assinatura não será renovada. Você continua no plano Terra até 05/12/2026 e depois passa para o plano padrão. As vagas adicionais também serão encerradas nessa data.'),
    ).toBeTruthy()
  })

  it('sem assinatura: "Sem assinatura"; cancelamento agendado mostra "vale até" e "Manter assinatura"; encerrada por retentativas mostra o motivo', () => {
    render(<MyPlanView />)
    expect(screen.getByTestId('plan-next-charge').textContent).toBe('Sem assinatura')
    cleanup()
    mocks.billing.mockReturnValue(ok(billing({ assinatura: sub({ cancelamentoAgendadoPara: '2026-12-05T15:00:00.000Z', podeDesfazer: true }) })))
    render(<MyPlanView />)
    expect(screen.getByTestId('billing-notices').textContent).toContain('Assinatura cancelada; vale até 05/12/2026')
    fireEvent.click(screen.getByRole('button', { name: 'Manter assinatura' }))
    expect(mocks.cancel).toHaveBeenCalledWith(false)
    cleanup()
    mocks.billing.mockReturnValue(ok(billing({ encerramento: { causa: 'retentativas_esgotadas', em: '2026-12-05T15:00:00.000Z' } })))
    render(<MyPlanView />)
    expect(screen.getByTestId('billing-notices').textContent).toContain('Sua assinatura foi encerrada porque não conseguimos cobrar o cartão.')
  })

  it('retorno do checkout (ZC-23): acompanha o estado real; não pago mostra "Tentar de novo"; ativado confirma', () => {
    mocks.search = new URLSearchParams('pagamento=retorno&intencao=i1')
    render(<MyPlanView />)
    expect(screen.getByTestId('payment-return').getAttribute('data-status')).toBe('processando')
    expect(screen.getByText('Pagamento em processamento')).toBeTruthy()
    cleanup()
    mocks.checkoutReturn.mockReturnValue(ok({ status: 'nao_concluido', tipo: 'plano', url: 'https://pay.test/c1' }))
    render(<MyPlanView />)
    expect(screen.getByText('Pagamento não concluído.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy()
    cleanup()
    mocks.checkoutReturn.mockReturnValue(ok({ status: 'ativada', tipo: 'plano', url: null }))
    render(<MyPlanView />)
    expect(screen.getByText('Assinatura ativada')).toBeTruthy()
  })

  it('carregando, erro com tentar novamente e tempo real ligado', () => {
    mocks.overview.mockReturnValue({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() })
    render(<MyPlanView />)
    expect(screen.getByTestId('my-plan-loading')).toBeTruthy()
    expect(mocks.realtime).toHaveBeenCalled()
    cleanup()
    const refetch = vi.fn()
    mocks.overview.mockReturnValue({ data: undefined, isLoading: false, isError: true, error: new Error('x'), refetch })
    render(<MyPlanView />)
    screen.getByRole('button', { name: 'Tentar novamente' }).click()
    expect(refetch).toHaveBeenCalled()
  })
})

describe('página de planos do app (ZC-12/ZC-23)', () => {
  const sol = { ...plano, id: 'sol', nome: 'Sol', precoMensal: 90, precoAnualMensal: 81, precoAnualTotal: 972 }
  const lua = { ...plano, id: 'lua', nome: 'Lua', precoMensal: 0, precoAnualMensal: 0, precoAnualTotal: 0 }

  it('grátis sem controle; o atual só com o selo "Plano atual"; os pagos com o botão (texto da integração); nada de "Em desenvolvimento"', () => {
    mocks.catalog.mockReturnValue(ok({ planos: [lua, plano, sol], atualId: 'terra', textoBotao: 'Assinar' }))
    render(<PlanCatalogView featuredLabel="Mais escolhido" />)
    const cards = screen.getAllByTestId('landing-plan')
    expect(cards).toHaveLength(3)
    expect(within(cards[0]!).getByText('Grátis')).toBeTruthy()
    expect(within(cards[0]!).queryByRole('button')).toBeNull()
    expect(within(cards[1]!).getAllByText('Plano atual')).toHaveLength(1)
    expect(within(cards[1]!).queryByRole('button')).toBeNull()
    expect(within(cards[1]!).getByText('ou R$ 45/mês no plano anual (R$ 540 por ano)')).toBeTruthy()
    expect(within(cards[2]!).getByRole('button', { name: 'Assinar' })).toBeTruthy()
    expect(screen.queryByText('Em desenvolvimento')).toBeNull()
  })

  it('com vagas compradas: o atual ganha "Gerenciar vagas"; sem permissão ou sem pagamento: só informativo', () => {
    mocks.catalog.mockReturnValue(ok({ planos: [plano, sol], atualId: 'terra', textoBotao: 'Assinar' }))
    mocks.billing.mockReturnValue(ok(billing({ vagas: [sub({ id: 'b1', tipo: 'vagas' })] })))
    render(<PlanCatalogView featuredLabel="Mais escolhido" />)
    expect(screen.getByRole('link', { name: 'Gerenciar vagas' }).getAttribute('href')).toBe('/acme/meu-plano#usuarios')
    cleanup()
    mocks.billing.mockReturnValue(ok(billing({ podeGerenciar: false })))
    render(<PlanCatalogView featuredLabel="Mais escolhido" />)
    expect(screen.queryByRole('button', { name: 'Assinar' })).toBeNull()
    cleanup()
    mocks.billing.mockReturnValue(ok(billing({ disponivel: false })))
    render(<PlanCatalogView featuredLabel="Mais escolhido" />)
    expect(screen.queryByRole('button', { name: 'Assinar' })).toBeNull()
  })

  it('assinar: escolhe o ciclo e cria o checkout; assinante no mesmo ciclo confirma a troca com a data da próxima cobrança', async () => {
    mocks.catalog.mockReturnValue(ok({ planos: [plano, sol], atualId: 'terra', textoBotao: 'Assinar' }))
    mocks.billing.mockReturnValue(ok(billing({ dadosCobranca: { razaoSocial: 'Acme', cnpj: '11.222.333/0001-81', email: 'f@acme.com', celular: '(11) 98765-4321' } })))
    mocks.checkout.mockResolvedValue({ url: 'https://pay.test/c1', intencaoId: 'i1' })
    render(<PlanCatalogView featuredLabel="Mais escolhido" />)
    fireEvent.click(screen.getByRole('button', { name: 'Assinar' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Assinar o plano Sol, cobrança anual' }))
    expect(mocks.checkout).toHaveBeenCalledWith({ planoId: 'sol', ciclo: 'anual' })
    cleanup()
    mocks.billing.mockReturnValue(ok(billing({ assinatura: sub() })))
    render(<PlanCatalogView featuredLabel="Mais escolhido" />)
    fireEvent.click(screen.getByRole('button', { name: 'Assinar' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Assinar o plano Sol, cobrança mensal' }))
    expect(await screen.findByText('A troca para o plano Sol vale a partir da próxima cobrança, em 05/12/2026. Não há cobrança proporcional.')).toBeTruthy()
  })

  it('vindo de /assinar (?assinar=&ciclo=): sem dados de cobrança, abre o diálogo "Dados de cobrança" sozinho', async () => {
    mocks.catalog.mockReturnValue(ok({ planos: [plano, sol], atualId: 'terra', textoBotao: 'Assinar' }))
    mocks.search = new URLSearchParams('assinar=sol&ciclo=mensal')
    render(<PlanCatalogView featuredLabel="Mais escolhido" />)
    expect(await screen.findByRole('dialog', { name: 'Dados de cobrança' })).toBeTruthy()
    expect(mocks.checkout).not.toHaveBeenCalled()
  })
})
