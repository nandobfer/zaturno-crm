/** @vitest-environment happy-dom */

import React from 'react'
import { AxiosError } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { GarimpeiroReasonDto } from '@/features/garimpeiro/types'

const mocks = vi.hoisted(() => ({ reasons: [] as GarimpeiroReasonDto[], create: vi.fn(), update: vi.fn(), archive: vi.fn(), toastError: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock({ keepLayoutId: true }))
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
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Motivos de desqualificação', () => {
  it('no celular, o motivo vira coluna: texto na largura toda e as ações numa linha própria (ZC-57)', () => {
    render(<ReasonsList canEdit />)
    const row = screen.getByTestId('garimpeiro-reason')
    expect(row.classList.contains('max-sm:flex-col')).toBe(true)
    const actions = screen.getByTestId('garimpeiro-reason-actions')
    expect(actions.classList.contains('max-sm:self-end')).toBe(true)
    expect(actions.contains(screen.getByLabelText('Editar motivo'))).toBe(true)
    expect(actions.contains(screen.getByLabelText('Arquivar motivo'))).toBe(true)
  })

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

  it('cadastrar consolida o formulário no motivo novo do topo, ligado pelo layoutId do rascunho', async () => {
    const { rerender } = render(<ReasonsList canEdit />)
    fireEvent.click(screen.getByRole('button', { name: /Novo motivo/ }))
    expect(screen.getByTestId('inline-row-form').getAttribute('data-layout-id')).toBe('garimpeiro-reason-draft')
    fireEvent.change(screen.getByRole('textbox', { name: /^Motivo(?!s)/ }), { target: { value: 'Revenda só pela internet' } })
    await waitFor(() => expect((screen.getByRole('button', { name: 'Cadastrar motivo' }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar motivo' }))
    await waitFor(() => expect(mocks.create).toHaveBeenCalled())
    const { onSuccess } = mocks.create.mock.calls[0]![1] as { onSuccess: () => void }
    mocks.reasons = [reason({ id: 'r2', texto: 'Revenda só pela internet', origem: 'pessoa', textoOriginal: null, barradas: 0 }), reason()]
    act(() => {
      rerender(<ReasonsList canEdit />)
      onSuccess()
    })
    expect(screen.queryByTestId('inline-row-form')).toBeNull()
    const rows = screen.getAllByTestId('garimpeiro-reason')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.textContent).toContain('Revenda só pela internet')
    expect(rows[0]!.getAttribute('data-layout-id')).toBe('garimpeiro-reason-draft')
    expect(rows[1]!.getAttribute('data-layout-id')).toBeNull()
  })

  it('lista virtualizada (mais de 50): o motivo em edição continua montado com o rascunho mesmo fora da janela visível', async () => {
    // O happy-dom não tem layout: a caixa de rolagem ganha 600px e cada linha 96px para o TanStack Virtual recortar.
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600)
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(600)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, top: 0, left: 0, right: 600, bottom: 96, width: 600, height: 96, toJSON: () => ({}) })
    const many = Array.from({ length: 60 }, (_, index) => reason({ id: `m${index}`, texto: `Motivo número ${index}`, textoOriginal: null }))
    mocks.reasons = many
    const { rerender } = render(<ReasonsList canEdit />)
    expect(screen.getAllByTestId('garimpeiro-reason').length).toBeLessThan(60)
    fireEvent.click(screen.getAllByLabelText('Editar motivo')[0]!)
    fireEvent.change(screen.getByRole('textbox', { name: /^Motivo(?!s)/ }), { target: { value: 'Rascunho que não pode sumir' } })
    // Outro motivo chega por tempo real e o editado vai para o fim, bem longe da janela visível.
    mocks.reasons = [...many.slice(1), many[0]!]
    rerender(<ReasonsList canEdit />)
    const field = screen.getByRole('textbox', { name: /^Motivo(?!s)/ }) as HTMLTextAreaElement
    expect(field.value).toBe('Rascunho que não pode sumir')
    expect(screen.queryByText('Motivo número 30')).toBeNull()
  })

  it('sem permissão de configurar: nenhuma ação de cadastro, edição ou arquivamento', () => {
    render(<ReasonsList canEdit={false} />)
    expect(screen.queryByRole('button', { name: /Novo motivo/ })).toBeNull()
    expect(screen.queryByLabelText('Editar motivo')).toBeNull()
    expect(screen.queryByLabelText('Arquivar motivo')).toBeNull()
  })
})
