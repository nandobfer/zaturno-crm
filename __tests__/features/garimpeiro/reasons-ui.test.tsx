/** @vitest-environment happy-dom */

import React from 'react'
import { AxiosError } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { GarimpeiroReasonDto } from '@/features/garimpeiro/types'

const mocks = vi.hoisted(() => ({ reasons: [] as GarimpeiroReasonDto[], create: vi.fn(), update: vi.fn(), archive: vi.fn(), toastError: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/garimpeiro/hooks/useGarimpeiro', () => {
  const mutation = (fn: (...args: unknown[]) => void) => () => ({ mutate: fn, isPending: false })
  return {
    useGarimpeiroReasons: () => ({ data: mocks.reasons, isLoading: false, isError: false, isSuccess: true, refetch: vi.fn() }),
    useArchiveReason: mutation(mocks.archive),
    useCreateReason: mutation(mocks.create),
    useUpdateReason: mutation(mocks.update),
    toastFormError: mocks.toastError,
  }
})

import { ReasonsList } from '@/features/garimpeiro/components/settings/ReasonsList'

/** ZC-52: motivos cadastrados e editados à mão, no mesmo formulário inline dos critérios. */

const reason = (over: Partial<GarimpeiroReasonDto> = {}): GarimpeiroReasonDto => ({
  id: 'r1',
  texto: 'Redes de franquias com compra centralizada',
  textoOriginal: 'franquia nao serve',
  origem: 'agente',
  autor: 'Ana',
  criadoEm: '2026-11-20T10:00:00.000Z',
  arquivado: false,
  barradas: 3,
  ...over,
})

const duplicate = () => new AxiosError('conflict', 'ERR_BAD_REQUEST', undefined, undefined, { status: 409, data: { success: false, code: 'REASON_ALREADY_EXISTS', error: 'Esse motivo já está cadastrado', details: { fieldErrors: [{ field: 'texto', reason: 'Esse motivo já está cadastrado' }] } } } as never)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.reasons = [reason()]
})
afterEach(() => cleanup())

describe('Motivos de desqualificação', () => {
  it('estado vazio oferece o cadastro manual e abre o formulário inline (sem modal) com foco no motivo', async () => {
    mocks.reasons = []
    render(<ReasonsList canEdit />)
    expect(screen.getByText(/Cadastre o que não serve como cliente/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Novo motivo' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    const field = screen.getByRole('textbox', { name: /^Motivo(?!s)/ }) as HTMLTextAreaElement
    expect(screen.getByTestId('inline-row-form')).toBeTruthy()
    expect(document.activeElement).toBe(field)
    fireEvent.change(field, { target: { value: 'Empresa que não vende para o nosso público' } })
    await waitFor(() => expect((screen.getByRole('button', { name: 'Cadastrar motivo' }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.keyDown(field, { key: 'Enter', metaKey: true })
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith({ texto: 'Empresa que não vende para o nosso público' }, expect.objectContaining({ onSuccess: expect.any(Function) })))
  })

  it('texto repetido: a mensagem aparece sob o campo, sem toast e com o formulário aberto', async () => {
    mocks.create.mockImplementation((_input: unknown, options: { onError: (error: unknown) => void }) => options.onError(duplicate()))
    render(<ReasonsList canEdit />)
    fireEvent.click(screen.getByRole('button', { name: /Novo motivo/ }))
    fireEvent.change(screen.getByRole('textbox', { name: /^Motivo(?!s)/ }), { target: { value: 'redes de franquias com compra centralizada' } })
    await waitFor(() => expect((screen.getByRole('button', { name: 'Cadastrar motivo' }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar motivo' }))
    expect(await screen.findByText('Esse motivo já está cadastrado')).toBeTruthy()
    expect(mocks.toastError).not.toHaveBeenCalled()
    expect(screen.getByTestId('inline-row-form')).toBeTruthy()
  })

  it('lápis edita o texto no lugar da linha (mesmo casco); Esc restaura sem gravar', async () => {
    render(<ReasonsList canEdit />)
    expect(screen.getByText('Redigido pelo agente')).toBeTruthy()
    expect(screen.getByText('3 empresas barradas')).toBeTruthy()
    expect(screen.getByText(/franquia nao serve/)).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Editar motivo'))
    expect(screen.queryByTestId('garimpeiro-reason')).toBeNull()
    const field = screen.getByRole('textbox', { name: /^Motivo(?!s)/ }) as HTMLTextAreaElement
    expect(field.value).toBe('Redes de franquias com compra centralizada')
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(screen.queryByTestId('inline-row-form')).toBeNull()
    expect(screen.getByTestId('garimpeiro-reason')).toBeTruthy()

    fireEvent.click(screen.getByLabelText('Editar motivo'))
    fireEvent.change(screen.getByRole('textbox', { name: /^Motivo(?!s)/ }), { target: { value: 'Redes de franquias' } })
    await waitFor(() => expect((screen.getByRole('button', { name: 'Salvar motivo' }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar motivo' }))
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ id: 'r1', texto: 'Redes de franquias' }, expect.anything()))
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('sem permissão de configurar: nenhuma ação de cadastro, edição ou arquivamento', () => {
    render(<ReasonsList canEdit={false} />)
    expect(screen.queryByRole('button', { name: /Novo motivo/ })).toBeNull()
    expect(screen.queryByLabelText('Editar motivo')).toBeNull()
    expect(screen.queryByLabelText('Arquivar motivo')).toBeNull()
  })
})
