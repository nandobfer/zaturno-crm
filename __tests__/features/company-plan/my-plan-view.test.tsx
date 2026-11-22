/** @vitest-environment happy-dom */

import React from 'react'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({
  perms: new Set<string>(),
  overview: vi.fn(),
  catalog: vi.fn(),
  realtime: vi.fn(),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/link', () => ({ default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.perms.has(key) }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/company-plan/hooks/useCompanyPlan', () => ({ useCompanyPlanOverview: () => mocks.overview(), useCompanyPlanCatalog: () => mocks.catalog() }))
vi.mock('@/features/company-plan/hooks/useCompanyPlanRealtime', () => ({ useCompanyPlanRealtime: mocks.realtime }))
vi.mock('@/features/layout/components/PageHeader', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }))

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
  uso,
  limiares: { alerta: 80, critico: 95 },
  ...over,
})
const ok = (data: unknown) => ({ data, isLoading: false, isError: false, refetch: vi.fn() })

beforeEach(() => {
  mocks.perms = new Set(['company_plan.view', 'company_plan.manage'])
  mocks.overview.mockReturnValue(ok(overview()))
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

  it('bloco Usuários: vaga adicional e "Contratar vagas" em desenvolvimento; sem "Alterar plano e contratar vagas", sem os botões', () => {
    render(<MyPlanView />)
    const seats = within(screen.getByTestId('plan-seats'))
    expect(seats.getByText('Vaga adicional: R$ 30,00 por usuário/mês')).toBeTruthy()
    expect(seats.getByRole('button', { name: 'Contratar vagas' }).hasAttribute('disabled')).toBe(true)
    expect(seats.getByText('Em desenvolvimento')).toBeTruthy()
    cleanup()
    mocks.perms = new Set(['company_plan.view'])
    render(<MyPlanView />)
    expect(screen.queryByRole('link', { name: 'Alterar plano' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Contratar vagas' })).toBeNull()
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

describe('página de planos do app (ZC-12)', () => {
  it('mesmo card da página inicial; o atual com o selo "Plano atual" e o botão desabilitado; os demais "Em desenvolvimento"', () => {
    mocks.catalog.mockReturnValue(ok({ planos: [{ ...plano, id: 'lua', nome: 'Lua', precoMensal: 0, precoAnualMensal: 0, precoAnualTotal: 0 }, plano], atualId: 'terra' }))
    render(<PlanCatalogView featuredLabel="Mais escolhido" />)
    const cards = screen.getAllByTestId('landing-plan')
    expect(cards).toHaveLength(2)
    expect(within(cards[0]!).getByText('Grátis')).toBeTruthy()
    expect(within(cards[0]!).getByText('Em desenvolvimento')).toBeTruthy()
    expect(within(cards[0]!).queryByRole('button')).toBeNull()
    expect(within(cards[1]!).getAllByText('Plano atual')).toHaveLength(2)
    expect(within(cards[1]!).getByRole('button', { name: 'Plano atual' }).hasAttribute('disabled')).toBe(true)
    expect(within(cards[1]!).getByText('ou R$ 45/mês no plano anual (R$ 540 por ano)')).toBeTruthy()
  })
})
