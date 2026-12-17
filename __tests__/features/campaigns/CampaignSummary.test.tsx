/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { FormProvider, useForm, useWatch } from 'react-hook-form'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/stock/hooks/useStock', () => ({ useStockAccess: () => ({ enabled: false, isLoading: false, fonte: null }), useStockLookup: () => ({ data: undefined, isLoading: false }) }))
vi.mock('@/features/stock/hooks/useStockRealtime', () => ({ useStockRealtime: () => undefined }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'acme' }) }))
vi.mock('@/lib/api', () => ({ default: { get: mocks.get }, api: { get: mocks.get }, apiErrorMessage: (_e: unknown, fallback: string) => fallback }))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ data: { empresas: [{ slug: 'acme', nome: 'Acme', filiais: [] }], escoposRestritos: [] } }) }))

import { AllocationField } from '@/features/campaigns/components/wizard/AllocationField'
import { ReservationField } from '@/features/campaigns/components/wizard/ReservationField'
import { CampaignSummary } from '@/features/campaigns/components/wizard/CampaignSummary'
import { ConfirmStep } from '@/features/campaigns/components/wizard/ConfirmStep'
import { DEFAULT_CAMPAIGN, type CampaignInput } from '@/features/campaigns/schemas'

const ok = (data: unknown) => Promise.resolve({ data: { success: true, data } })
const members = [
  { id: 'm1', nome: 'Ana Souza', filiais: ['b1'] },
  { id: 'm2', nome: 'Bruno Lima', filiais: ['b2'] },
]
const branches = [
  { id: 'b1', nome: 'Matriz', uf: 'MG', cidade: 'BH' },
  { id: 'b2', nome: 'Filial Centro', uf: 'GO', cidade: 'Goiânia' },
]

function route(url: string) {
  if (url.endsWith('/members')) return ok(members)
  if (url.endsWith('/branches')) return ok(branches)
  if (url.endsWith('/campaigns/channel-limit')) return ok({ registrationId: 'r', numero: 'Acme', tier: 'TIER_1K', limite: 1000 })
  if (url.endsWith('/campaigns/allocation-options')) return ok({ agente: { disponivel: false, motivo: 'O Agente Atendente está desligado nesta empresa.' } })
  if (url.endsWith('/campaigns/whatsapp-templates')) return ok({ registrationId: 'r', isGlobalWaba: false, numero: 'Acme', templates: [], lastSyncedAt: null, syncError: null })
  return ok([])
}

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } })

function Form({ values, children }: { values: Partial<CampaignInput>; children: React.ReactNode }) {
  const form = useForm<CampaignInput>({ defaultValues: { ...DEFAULT_CAMPAIGN, ...values } })
  return <FormProvider {...form}>{children}</FormProvider>
}

function ReservaHoras() {
  const horas = useWatch<CampaignInput>({ name: 'alocacao.reservaHoras' }) as number | undefined
  return <output data-testid="reserva-horas">{String(horas)}</output>
}

function Vendedores() {
  const vendedores = useWatch<CampaignInput>({ name: 'alocacao.vendedores' }) as string[] | undefined
  return <output data-testid="vendedores">{(vendedores ?? []).join(',')}</output>
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.get.mockImplementation(route)
})
afterEach(() => cleanup())

describe('responsáveis: modo manual', () => {
  it('busca o vendedor, Enter adiciona como chip abaixo, escolhido sai da lista e pode ser removido', async () => {
    render(
      <QueryClientProvider client={client()}>
        <Form values={{ alocacao: { modo: 'manual', vendedores: [] } }}>
          <AllocationField readOnly={false} />
          <Vendedores />
        </Form>
      </QueryClientProvider>,
    )
    const input = await screen.findByRole('combobox', { name: 'Vendedores responsáveis' })
    fireEvent.focus(input)
    expect(await screen.findByText('Matriz')).toBeTruthy() // filial como descrição
    fireEvent.change(input, { target: { value: 'bruno' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByTestId('vendedores').textContent).toBe('m2')
    expect(screen.getByText('1 vendedor escolhido.')).toBeTruthy()
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '' } })
    expect(screen.queryByRole('option', { name: /Bruno Lima/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Remover Bruno Lima' }))
    expect(screen.getByTestId('vendedores').textContent).toBe('')
  })

  it('voltar para "Por filial" limpa os vendedores', async () => {
    render(
      <QueryClientProvider client={client()}>
        <Form values={{ alocacao: { modo: 'manual', vendedores: ['m1'] } }}>
          <AllocationField readOnly={false} />
          <Vendedores />
        </Form>
      </QueryClientProvider>,
    )
    fireEvent.click(await screen.findByRole('radio', { name: /Por filial/ }))
    expect(screen.getByTestId('vendedores').textContent).toBe('')
    expect(screen.queryByRole('combobox')).toBeNull()
  })
})

describe('tempo de reserva da conversa (issue #245)', () => {
  it('campo na etapa Agenda com o texto de apoio e o padrão de 24 horas; trocar o modo não perde o valor', async () => {
    render(
      <QueryClientProvider client={client()}>
        <Form values={{ alocacao: { modo: 'manual', vendedores: ['m1'], reservaHoras: 36 } }}>
          <AllocationField readOnly={false} />
          <ReservationField readOnly={false} />
          <ReservaHoras />
        </Form>
      </QueryClientProvider>,
    )
    const input = screen.getByLabelText('Tempo de reserva da conversa (horas)') as HTMLInputElement
    expect(input.value).toBe('36')
    expect(screen.getByText('Tempo que a vendedora tem para responder o cliente antes de a conversa ir para o Bolsão.')).toBeTruthy()
    fireEvent.click(await screen.findByRole('radio', { name: /Por filial/ }))
    expect(screen.getByTestId('reserva-horas').textContent).toBe('36')
  })

  it('somente leitura (detalhe da campanha): o campo aparece desabilitado', () => {
    render(
      <QueryClientProvider client={client()}>
        <Form values={{}}>
          <ReservationField readOnly />
        </Form>
      </QueryClientProvider>,
    )
    const input = screen.getByLabelText('Tempo de reserva da conversa (horas)') as HTMLInputElement
    expect(input.value).toBe('24')
    expect(input.disabled).toBe(true)
  })
})


describe('resumo da campanha (etapa Confirmar)', () => {
  const values: CampaignInput = {
    ...DEFAULT_CAMPAIGN,
    nome: 'Safra 2026',
    objetivo: 'Pneus agrícolas',
    segmento: { filiais: ['b1'], filtros: { ufs: ['MG'], etapas: ['lead'] } },
    alocacao: { modo: 'manual', vendedores: ['m1'] },
  }

  function renderConfirm(props: Partial<React.ComponentProps<typeof ConfirmStep>> = {}) {
    render(
      <QueryClientProvider client={client()}>
        <Form values={values}>
          <ConfirmStep audience={{ clientes: 8, contatos: 10 }} blockers={[]} {...props} />
        </Form>
      </QueryClientProvider>,
    )
  }

  it('mostra nome, indicadores, filiais e vendedores como chips e avisos do que falta', async () => {
    renderConfirm()
    expect(screen.getByTestId('summary-name').textContent).toBe('Safra 2026')
    expect(screen.queryByText('Custo estimado')).toBeNull()
    expect(await screen.findByText('Matriz · MG')).toBeTruthy()
    expect(await screen.findByText('Ana Souza')).toBeTruthy()
    expect(screen.getByText('Lead')).toBeTruthy()
    expect(screen.getByText('Nenhuma oferta escolhida.')).toBeTruthy()
    expect(screen.getByText('Nenhum template escolhido.')).toBeTruthy()
    expect(screen.getByText('Tudo pronto para submeter.')).toBeTruthy()
    // Tempo de reserva junto dos responsáveis (issue #245); sem o campo, o padrão de 24 horas.
    expect(screen.getByText('Tempo de reserva da conversa')).toBeTruthy()
    expect(screen.getByText('24 horas')).toBeTruthy()
  })

  it('ZC-90: modo "Agente Atendente" no resumo, sem vendedores nem tempo de reserva', async () => {
    render(
      <QueryClientProvider client={client()}>
        <Form values={{ ...values, alocacao: { modo: 'agente', vendedores: [], reservaHoras: 24 } }}>
          <ConfirmStep audience={{ clientes: 8, contatos: 10 }} blockers={[]} />
        </Form>
      </QueryClientProvider>,
    )
    expect(screen.getByText('Agente Atendente (responde primeiro e passa ao vendedor)')).toBeTruthy()
    expect(screen.queryByText('Tempo de reserva da conversa')).toBeNull()
    expect(screen.queryByText('Vendedores')).toBeNull()
  })

  it('"Editar" e as pendências levam à etapa; sem navegação (somente leitura) não aparecem', async () => {
    const onGoTo = vi.fn()
    renderConfirm({ onGoTo, blockers: [{ message: 'Defina a data de início na etapa Agenda.', step: 'agenda' }] })
    fireEvent.click(screen.getByRole('button', { name: 'Editar oferta' }))
    expect(onGoTo).toHaveBeenLastCalledWith('oferta')
    fireEvent.click(screen.getByRole('button', { name: /Defina a data de início/ }))
    expect(onGoTo).toHaveBeenLastCalledWith('agenda', undefined)
    cleanup()
    renderConfirm()
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Editar/ })).toBeNull())
  })

  it('revisão da aprovação (sem onEdit) não mostra "Editar"', () => {
    render(
      <QueryClientProvider client={client()}>
        <CampaignSummary values={values} audience={{ clientes: 8, contatos: 10 }} />
      </QueryClientProvider>,
    )
    expect(screen.queryByRole('button', { name: /^Editar/ })).toBeNull()
  })

  it('regressão #153: "Compra de produtos" mostra cada regra com os nomes dos produtos em chips; o atalho diz "os produtos da campanha"', async () => {
    const P1 = '64b000000000000000000001'
    const P2 = '64b000000000000000000002'
    mocks.get.mockImplementation((url: string, config?: { params?: { ids?: string } }) =>
      url.endsWith('/products/options') ? ok([{ id: P1, nome: 'Pneu 295' }, { id: P2, nome: 'Óleo 15W40' }].filter((item) => config?.params?.ids?.split(',').includes(item.id))) : route(url),
    )
    const compraProdutos = [
      { tipo: 'comprou', produtos: { productIds: [P1, P2] }, periodoMeses: 6, quantidadeMinima: 10 },
      { tipo: 'nao_comprou', produtos: { atalho: 'campanha' }, periodoMeses: 12 },
    ] as unknown as CampaignInput['segmento']['filtros']['compraProdutos']
    render(
      <QueryClientProvider client={client()}>
        <CampaignSummary values={{ ...values, segmento: { filiais: 'todas', filtros: { compraProdutos } } }} audience={{ clientes: 8, contatos: 10 }} />
      </QueryClientProvider>,
    )
    const rules = screen.getByRole('list', { name: 'Regras de compra de produtos' })
    expect(rules.textContent).toContain('Comprou 2 produtos em 6 meses (mín. 10 de algum)')
    expect(rules.textContent).toContain('Não comprou os produtos da campanha em 12 meses')
    expect(await screen.findByText('Pneu 295')).toBeTruthy()
    expect(screen.getByText('Óleo 15W40')).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Produtos da regra 2' })).toBeNull()
  })

  it('"Cotação não fechada" aparece no resumo com o texto do filtro e os nomes dos produtos; sem o filtro, a linha não existe', async () => {
    const P1 = '64b000000000000000000001'
    mocks.get.mockImplementation((url: string, config?: { params?: { ids?: string } }) =>
      url.endsWith('/products/options') ? ok([{ id: P1, nome: 'Pneu 295' }].filter((item) => config?.params?.ids?.split(',').includes(item.id))) : route(url),
    )
    const cotacaoNaoFechada = { periodo: { atalho: 'ultimos_90_dias' as const }, motivos: ['preco' as const], valor: { de: 10000, ate: null }, productIds: [P1] }
    const { rerender } = render(
      <QueryClientProvider client={client()}>
        <CampaignSummary values={{ ...values, segmento: { filiais: 'todas', filtros: { cotacaoNaoFechada } } }} audience={{ clientes: 8, contatos: 10 }} />
      </QueryClientProvider>,
    )
    expect(screen.getByText('Cotação não fechada')).toBeTruthy()
    await waitFor(() => expect(screen.getByTestId('summary-unclosed').textContent).toBe('perdidas por Preço acima do esperado, últimos 90 dias, acima de R$ 10.000,00, produtos Pneu 295'))
    rerender(
      <QueryClientProvider client={client()}>
        <CampaignSummary values={values} audience={{ clientes: 8, contatos: 10 }} />
      </QueryClientProvider>,
    )
    expect(screen.queryByTestId('summary-unclosed')).toBeNull()
  })

  it('campos do cliente (ZC-87): uma linha por campo com o nome do campo e as opções em chips', async () => {
    mocks.get.mockImplementation((url: string) => (url.endsWith('/campaigns/client-fields') ? ok([{ chave: 'categoria', rotulo: 'Categoria', tipo: 'lista', opcoes: ['Varejo', 'Atacado'] }]) : route(url)))
    render(
      <QueryClientProvider client={client()}>
        <CampaignSummary values={{ ...values, segmento: { filiais: 'todas', filtros: { camposCliente: [{ chave: 'categoria', valores: ['Varejo', 'Atacado'] }] } } }} audience={{ clientes: 8, contatos: 10 }} />
      </QueryClientProvider>,
    )
    const chips = await screen.findByRole('list', { name: 'Opções de Categoria' })
    expect(chips.textContent).toContain('Varejo')
    expect(chips.textContent).toContain('Atacado')
  })
})
