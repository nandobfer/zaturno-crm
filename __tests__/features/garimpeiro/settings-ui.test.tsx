/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { GarimpeiroSettingsDto } from '@/features/garimpeiro/types'

const mocks = vi.hoisted(() => ({ toggle: vi.fn(), remove: vi.fn(), update: vi.fn(), push: vi.fn(), can: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/components/motion/AnimatedNumber', () => ({ AnimatedNumber: ({ value }: { value: number }) => <span>{value}</span> }))
vi.mock('@/features/garimpeiro/hooks/useGarimpeiro', () => {
  const mutation = (fn: (...args: unknown[]) => void) => () => ({ mutate: fn, isPending: false })
  return {
    useToggleGarimpeiro: mutation(mocks.toggle),
    useCreateCriterion: mutation(vi.fn()),
    useUpdateCriterion: mutation(mocks.update),
    useDeleteCriterion: mutation(mocks.remove),
    useReorderCriteria: mutation(vi.fn()),
  }
})

import { CriteriaList } from '@/features/garimpeiro/components/settings/CriteriaList'
import { GarimpeiroToggleCard } from '@/features/garimpeiro/components/settings/GarimpeiroToggleCard'

const settings = (over: Partial<GarimpeiroSettingsDto> = {}): GarimpeiroSettingsDto => ({
  ativo: false,
  global: true,
  plano: { available: true, reason: null },
  criterios: [
    { id: 'c1', nome: 'Atacadista de alimentos', descricao: '', peso: 40, arquivado: false, usado: true },
    { id: 'c2', nome: 'Usa WhatsApp para vender', descricao: '', peso: 30, arquivado: false, usado: false },
  ],
  totalPossivel: 70,
  ativos: 2,
  pontuacaoMinima: 50,
  colunaDestino: 'col-ia',
  responsavelId: null,
  responsavelInvalido: false,
  desqualificacao: { acao: 'perdido', coluna: null },
  desqualificacaoAviso: null,
  pendencias: [],
  ultimaExecucaoEm: null,
  updatedAt: null,
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockReturnValue(true)
})
afterEach(() => cleanup())

describe('Empresa alvo ideal', () => {
  it('lista numerada com o total possível e a contagem de ativos', () => {
    render(<CriteriaList data={settings()} canEdit />)
    expect(screen.getAllByTestId('garimpeiro-criterion')).toHaveLength(2)
    expect(screen.getByTestId('garimpeiro-total').textContent).toContain('70')
    expect(screen.getByTestId('garimpeiro-total').textContent).toContain('2 ativos')
    expect(screen.getByText('1.')).toBeTruthy()
  })

  it('excluir só o critério que nunca pontuou; o usado pede para arquivar', () => {
    render(<CriteriaList data={settings()} canEdit />)
    const used = screen.getByLabelText('Excluir Atacadista de alimentos')
    expect(used.hasAttribute('disabled') || used.getAttribute('aria-disabled') === 'true').toBe(true)
    fireEvent.click(screen.getByLabelText('Excluir Usa WhatsApp para vender'))
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    expect(mocks.remove).toHaveBeenCalledWith('c2')
  })

  it('sem critérios mostra o estado vazio', () => {
    render(<CriteriaList data={settings({ criterios: [], totalPossivel: 0, ativos: 0 })} canEdit />)
    expect(screen.getByText('Nenhum critério ainda')).toBeTruthy()
  })
})

describe('Interruptor da empresa', () => {
  it('pendências com o link para a sub-aba certa e o interruptor bloqueado', () => {
    const onGoTo = vi.fn()
    render(
      <GarimpeiroToggleCard
        data={settings({ pendencias: [{ codigo: 'minima', mensagem: 'Defina a pontuação mínima', destino: { aba: 'empresa-alvo', campo: 'pontuacaoMinima' } }] })}
        canConfigure
        onGoTo={onGoTo}
      />,
    )
    expect(screen.getByTestId('garimpeiro-pendencias').textContent).toContain('defina a pontuação mínima')
    fireEvent.click(screen.getByText('Ir para Empresa alvo ideal'))
    expect(onGoTo).toHaveBeenCalledWith('empresa-alvo')
    expect(screen.getByRole('switch').hasAttribute('disabled') || screen.getByRole('switch').getAttribute('aria-disabled') === 'true').toBe(true)
  })

  it('global desligado: aviso com link para a IA para quem administra', () => {
    render(<GarimpeiroToggleCard data={settings({ global: false })} canConfigure onGoTo={vi.fn()} />)
    expect(screen.getByText(/desligado em Integrações/)).toBeTruthy()
    fireEvent.click(screen.getByText('Ir para Inteligência artificial'))
    expect(mocks.push).toHaveBeenCalledWith(expect.stringContaining('/agente-garimpeiro/configuracao'))
  })
})
