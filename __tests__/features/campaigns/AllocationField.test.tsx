/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FormProvider, useForm, useWatch } from 'react-hook-form'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ options: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/campaigns/hooks/useAllocationOptions', () => ({ useAllocationOptions: () => mocks.options() }))
vi.mock('@/features/campaigns/hooks/usePlanWithChannelLimit', () => ({ usePlanWithChannelLimit: () => ({ plan: null, hasDate: false, limit: { status: 'ready' } }) }))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({
  useCompanyMembers: () => ({ data: [], isLoading: false }),
  useCompanyBranches: () => ({ data: [], isLoading: false }),
}))

import { ScheduleStep } from '@/features/campaigns/components/wizard/ScheduleStep'
import { DEFAULT_CAMPAIGN, type CampaignInput } from '@/features/campaigns/schemas'

/** ZC-90: opção "Agente Atendente" na etapa Agenda (responsáveis pelas respostas). */

afterEach(() => cleanup())
beforeEach(() => mocks.options.mockReturnValue({ isLoading: false, data: { agente: { disponivel: true, motivo: null } } }))

function Mode() {
  return <output data-testid="modo">{JSON.stringify(useWatch<CampaignInput>({ name: 'alocacao' }))}</output>
}

function Step({ alocacao = DEFAULT_CAMPAIGN.alocacao }: { alocacao?: CampaignInput['alocacao'] }) {
  const form = useForm<CampaignInput>({ defaultValues: { ...DEFAULT_CAMPAIGN, alocacao } })
  return (
    <FormProvider {...form}>
      <ScheduleStep readOnly={false} total={10} />
      <Mode />
    </FormProvider>
  )
}

const radio = (name: string) => screen.queryByRole('radio', { name })
const allocation = () => JSON.parse(screen.getByTestId('modo').textContent!) as CampaignInput['alocacao']

describe('Responsáveis pelas respostas', () => {
  it('com o agente disponível oferece "Agente Atendente"; escolher esconde a reserva e limpa os vendedores', () => {
    render(<Step alocacao={{ modo: 'manual', vendedores: ['b2b2b2b2b2b2b2b2b2b2b2b2'], reservaHoras: 24 }} />)
    expect(screen.queryByLabelText('Tempo de reserva da conversa (horas)')).not.toBeNull()
    fireEvent.click(radio('Agente Atendente')!)
    expect(allocation()).toMatchObject({ modo: 'agente', vendedores: [] })
    expect(screen.getByText('As respostas são atendidas primeiro pelo Agente Atendente, que passa ao vendedor quando necessário.')).toBeTruthy()
    expect(screen.queryByLabelText('Tempo de reserva da conversa (horas)')).toBeNull()
    fireEvent.click(radio('Por filial (vendedor do cliente)')!)
    expect(screen.queryByLabelText('Tempo de reserva da conversa (horas)')).not.toBeNull()
  })

  it('tempo de reserva inválido volta ao padrão ao escolher o agente (não trava o formulário)', () => {
    render(<Step alocacao={{ modo: 'filial', vendedores: [], reservaHoras: Number.NaN }} />)
    fireEvent.click(radio('Agente Atendente')!)
    expect(allocation().reservaHoras).toBe(24)
  })

  it('sem o agente a opção não aparece', () => {
    mocks.options.mockReturnValue({ isLoading: false, data: { agente: { disponivel: false, motivo: 'O Agente Atendente está desligado nesta empresa.' } } })
    render(<Step />)
    expect(radio('Por filial (vendedor do cliente)')).not.toBeNull()
    expect(radio('Agente Atendente')).toBeNull()
  })

  it('campanha gravada como agente com o agente indisponível: opção desabilitada e aviso com o motivo', () => {
    mocks.options.mockReturnValue({ isLoading: false, data: { agente: { disponivel: false, motivo: 'O Agente Atendente está desligado nesta empresa.' } } })
    render(<Step alocacao={{ modo: 'agente', vendedores: [], reservaHoras: 24 }} />)
    expect(radio('Agente Atendente')!.hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('O Agente Atendente está desligado nesta empresa.')
  })

  it('carregando as opções mostra o skeleton no lugar do seletor', () => {
    mocks.options.mockReturnValue({ isLoading: true, data: undefined })
    render(<Step />)
    expect(screen.queryByRole('radiogroup', { name: 'Responsáveis pelas respostas' })).toBeNull()
  })
})
