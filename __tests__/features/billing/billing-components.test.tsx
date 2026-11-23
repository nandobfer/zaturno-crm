/** @vitest-environment happy-dom */

import React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ save: vi.fn(), perms: new Set<string>(['company_plan.manage']) }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/link', () => ({ default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }))
vi.mock('@/features/billing/hooks/useBilling', () => ({ useSaveBillingData: () => ({ mutateAsync: mocks.save, isPending: false }) }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => mocks.perms.has(key) }) }))

import { BillingDataDialog } from '@/features/billing/components/BillingDataDialog'
import { PlanLimitDialog } from '@/features/company-plan/components/PlanLimitDialog'
import { PLAN_LIMIT_EVENT } from '@/lib/api'

beforeEach(() => {
  mocks.save.mockResolvedValue({})
  mocks.perms = new Set(['company_plan.manage'])
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const input = (label: string) => screen.getByLabelText(new RegExp(`^${label}`)) as HTMLInputElement

describe('"Dados de cobrança" (ZC-23, §6.5)', () => {
  it('CNPJ com dígito errado e celular curto: mensagens em pt-BR e "Salvar" desabilitado', async () => {
    render(<BillingDataDialog open onOpenChange={vi.fn()} initial={null} />)
    fireEvent.change(input('Razão social'), { target: { value: 'Acme Ltda' } })
    fireEvent.change(input('CNPJ'), { target: { value: '11222333000100' } })
    fireEvent.change(input('Celular'), { target: { value: '119876' } })
    fireEvent.change(input('E-mail de cobrança'), { target: { value: 'financeiro@acme.com' } })
    expect(await screen.findByText('CNPJ inválido')).toBeTruthy()
    expect(await screen.findByText('Celular inválido: use DDD + número')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(true)
  })

  it('válido: máscara no CNPJ e no celular, grava só os dígitos e segue (ex.: para o checkout)', async () => {
    const onSaved = vi.fn()
    const onOpenChange = vi.fn()
    render(<BillingDataDialog open onOpenChange={onOpenChange} initial={null} onSaved={onSaved} />)
    fireEvent.change(input('Razão social'), { target: { value: 'Acme Ltda' } })
    fireEvent.change(input('CNPJ'), { target: { value: '11222333000181' } })
    expect(input('CNPJ').value).toBe('11.222.333/0001-81')
    fireEvent.change(input('Celular'), { target: { value: '11987654321' } })
    expect(input('Celular').value).toBe('(11) 98765-4321')
    fireEvent.change(input('E-mail de cobrança'), { target: { value: 'financeiro@acme.com' } })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ razaoSocial: 'Acme Ltda', cnpj: '11222333000181', email: 'financeiro@acme.com', celular: '11987654321' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onSaved).toHaveBeenCalled()
  })
})

describe('aviso de limite com "Contratar vagas" (ZC-23, §7.5)', () => {
  const fire = (details: unknown) => act(() => void window.dispatchEvent(new CustomEvent(PLAN_LIMIT_EVENT, { detail: { message: 'Seu plano Terra permite 4 usuários.', details } })))

  it('com details.vagas: "Contratar vagas" leva ao bloco Usuários do Meu plano; sem, só "Melhorar plano"', async () => {
    render(<PlanLimitDialog slug="acme" />)
    fire({ feature: 'usuarios', vagas: true })
    expect((await screen.findByRole('link', { name: 'Contratar vagas' })).getAttribute('href')).toBe('/acme/meu-plano#usuarios')
    cleanup()
    render(<PlanLimitDialog slug="acme" />)
    fire({ feature: 'usuarios', vagas: false })
    await screen.findByTestId('plan-limit-message')
    expect(screen.queryByRole('link', { name: 'Contratar vagas' })).toBeNull()
  })

  it('sem permissão de gerenciar o plano: nenhum dos dois', async () => {
    mocks.perms = new Set()
    render(<PlanLimitDialog slug="acme" />)
    fire({ feature: 'usuarios', vagas: true })
    await screen.findByTestId('plan-limit-message')
    expect(screen.queryByRole('link', { name: 'Contratar vagas' })).toBeNull()
  })
})
