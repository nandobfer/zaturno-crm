/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { GarimpeiroSettingsDto } from '@/features/garimpeiro/types'

const mocks = vi.hoisted(() => ({ toggle: vi.fn(), remove: vi.fn(), update: vi.fn(), create: vi.fn(), push: vi.fn(), can: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/components/motion/AnimatedNumber', () => ({ AnimatedNumber: ({ value }: { value: number }) => <span>{value}</span> }))
vi.mock('@/features/garimpeiro/hooks/useGarimpeiro', () => {
  const mutation = (fn: (...args: unknown[]) => void) => () => ({ mutate: fn, isPending: false })
  return {
    useToggleGarimpeiro: mutation(mocks.toggle),
    useCreateCriterion: mutation(mocks.create),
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

describe('Empresa alvo ideal: formulário inline (ZC-52)', () => {
  const saveButton = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement

  it('Novo critério abre o formulário na lista (sem modal), no fim e com foco no nome; Ctrl+Enter salva', async () => {
    render(<CriteriaList data={settings()} canEdit />)
    fireEvent.click(screen.getByRole('button', { name: /Novo critério/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    const form = screen.getByTestId('inline-row-form')
    expect(form.textContent).toContain('3.')
    const nome = screen.getByLabelText(/^Critério/) as HTMLInputElement
    expect(document.activeElement).toBe(nome)
    fireEvent.change(nome, { target: { value: 'Tem loja física' } })
    fireEvent.click(screen.getByRole('button', { name: '20 pts' }))
    await waitFor(() => expect(saveButton('Adicionar critério').disabled).toBe(false))
    expect(screen.getByTestId('garimpeiro-total-projected').textContent).toContain('90')
    expect(screen.getByTestId('criterion-share').textContent).toContain('22% do total')
    fireEvent.keyDown(nome, { key: 'Enter', ctrlKey: true })
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith({ nome: 'Tem loja física', descricao: '', peso: 20 }, expect.objectContaining({ onSuccess: expect.any(Function) })))
  })

  it('Esc cancela sem gravar e devolve o botão de novo critério', () => {
    render(<CriteriaList data={settings()} canEdit />)
    fireEvent.click(screen.getByRole('button', { name: /Novo critério/ }))
    fireEvent.keyDown(screen.getByLabelText(/^Critério/), { key: 'Escape' })
    expect(screen.queryByTestId('inline-row-form')).toBeNull()
    expect(mocks.create).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Novo critério/ })).toBeTruthy()
  })

  it('lápis troca a linha pelo formulário no mesmo lugar, com os valores; salvar só depois de mudar', async () => {
    render(<CriteriaList data={settings()} canEdit />)
    fireEvent.click(screen.getByLabelText('Editar Usa WhatsApp para vender'))
    expect(screen.getAllByTestId('garimpeiro-criterion')).toHaveLength(1)
    const form = screen.getByTestId('inline-row-form')
    expect(form.textContent).toContain('2.')
    expect((screen.getByLabelText(/^Critério/) as HTMLInputElement).value).toBe('Usa WhatsApp para vender')
    expect(saveButton('Salvar critério').disabled).toBe(true)
    fireEvent.change(screen.getByLabelText(/^Pontuação/), { target: { value: '50' } })
    await waitFor(() => expect(saveButton('Salvar critério').disabled).toBe(false))
    expect(screen.getByTestId('garimpeiro-total-projected').textContent).toContain('90')
    fireEvent.click(saveButton('Salvar critério'))
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ id: 'c2', patch: { nome: 'Usa WhatsApp para vender', descricao: '', peso: 50 } }, expect.anything()))
  })

  it('com formulário aberto ninguém arrasta', () => {
    render(<CriteriaList data={settings()} canEdit />)
    fireEvent.click(screen.getByLabelText('Editar Usa WhatsApp para vender'))
    expect((screen.getByLabelText('Mover Atacadista de alimentos') as HTMLButtonElement).disabled).toBe(true)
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
