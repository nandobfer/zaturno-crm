/** @vitest-environment happy-dom */

import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ perms: new Set<string>(), overview: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/link', () => ({ default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.perms.has(key) }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/company-plan/hooks/useCompanyPlan', () => ({ useCompanyPlanOverview: (enabled: boolean) => (enabled ? mocks.overview() : { data: undefined }) }))
vi.mock('@/features/company-plan/hooks/useCompanyPlanRealtime', () => ({ useCompanyPlanRealtime: vi.fn() }))

import { PlanUsageBanner } from '@/features/company-plan/components/PlanUsageBanner'
import { PlanLimitDialog } from '@/features/company-plan/components/PlanLimitDialog'
import { PLAN_LIMIT_EVENT } from '@/lib/api'

const item = (feature: string, usado: number, limite: number | null) => ({ feature, label: feature, usado, limite, janela: null })
const data = (uso: unknown[]) => ({ data: { uso, limiares: { alerta: 80, critico: 95 } } })

beforeEach(() => {
  window.localStorage.clear()
  mocks.perms = new Set(['company_plan.view', 'company_plan.manage'])
  mocks.overview.mockReturnValue(data([item('clientes', 96, 100), item('filiais', 1, 10)]))
})
afterEach(() => cleanup())

describe('faixa de consumo no topo (ZC-12)', () => {
  it('no vermelho, mostra o percentual com "Ver meu plano"; em 100%, "atingiu o limite"', () => {
    render(<PlanUsageBanner />)
    expect(screen.getByText('Você já usou 96% de clientes cadastrados do seu plano.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver meu plano' }).getAttribute('href')).toBe('/acme/meu-plano')
    cleanup()
    mocks.overview.mockReturnValue(data([item('clientes', 100, 100)]))
    render(<PlanUsageBanner />)
    expect(screen.getByText('Você atingiu o limite de clientes cadastrados do seu plano.')).toBeTruthy()
  })

  it('fora do vermelho ou sem "Ver plano e consumo": nada', () => {
    mocks.overview.mockReturnValue(data([item('clientes', 90, 100)]))
    render(<PlanUsageBanner />)
    expect(screen.queryByTestId('plan-usage-banner')).toBeNull()
    cleanup()
    mocks.overview.mockReturnValue(data([item('clientes', 100, 100)]))
    mocks.perms = new Set()
    render(<PlanUsageBanner />)
    expect(screen.queryByTestId('plan-usage-banner')).toBeNull()
  })

  it('fechada, não volta no mesmo dia; volta quando outro recurso entra no vermelho', () => {
    render(<PlanUsageBanner />)
    fireEvent.click(screen.getByRole('button', { name: 'Fechar o aviso do plano' }))
    expect(screen.queryByTestId('plan-usage-banner')).toBeNull()
    cleanup()
    render(<PlanUsageBanner />)
    expect(screen.queryByTestId('plan-usage-banner')).toBeNull()
    cleanup()
    mocks.overview.mockReturnValue(data([item('clientes', 96, 100), item('filiais', 10, 10)]))
    render(<PlanUsageBanner />)
    expect(screen.getByTestId('plan-usage-banner')).toBeTruthy()
  })
})

describe('aviso de bloqueio pelo limite do plano (ZC-12)', () => {
  it('abre com o texto do servidor e o "Melhorar plano" para a página de planos da empresa', async () => {
    render(<PlanLimitDialog slug="acme" />)
    act(() => {
      window.dispatchEvent(new CustomEvent(PLAN_LIMIT_EVENT, { detail: { message: 'Seu plano Lua permite 10 clientes cadastrados. Para continuar, melhore o seu plano.' } }))
    })
    expect(await screen.findByText('Limite do plano atingido')).toBeTruthy()
    expect(screen.getByTestId('plan-limit-message').textContent).toBe('Seu plano Lua permite 10 clientes cadastrados. Para continuar, melhore o seu plano.')
    expect(screen.getByRole('link', { name: 'Melhorar plano' }).getAttribute('href')).toBe('/acme/meu-plano/planos')
  })

  it('sem "Alterar plano e contratar vagas" ou na administração (sem empresa aberta): sem o botão', async () => {
    mocks.perms = new Set(['company_plan.view'])
    render(<PlanLimitDialog slug="acme" />)
    act(() => {
      window.dispatchEvent(new CustomEvent(PLAN_LIMIT_EVENT, { detail: { message: 'Bloqueado' } }))
    })
    expect(await screen.findByText('Limite do plano atingido')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Melhorar plano' })).toBeNull()
    cleanup()
    mocks.perms = new Set(['company_plan.manage'])
    render(<PlanLimitDialog />)
    act(() => {
      window.dispatchEvent(new CustomEvent(PLAN_LIMIT_EVENT, { detail: { message: 'Bloqueado' } }))
    })
    expect(await screen.findByText('Limite do plano atingido')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Melhorar plano' })).toBeNull()
  })
})
