/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { BatchReviewDto } from '@/features/users/services/batch-create-service'

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())

import { BatchReviewTable } from '@/features/users/components/batch-create/BatchReviewTable'

afterEach(cleanup)

const review: BatchReviewDto = {
  linhas: [
    { linha: 1, original: 'Ana; ana@x.com; 44999998888', nome: 'Ana', email: 'ana@x.com', telefone: '5544999998888', situacao: 'cadastrar', motivo: null },
    { linha: 2, original: 'sem email', nome: 'sem email', email: '', telefone: '', situacao: 'invalido', motivo: 'Linha sem e-mail' },
  ],
  contagem: { cadastrar: 1, cadastrado: 0, invalido: 1, repetido: 0 },
  limite: 200,
}

describe('revisão do cadastro em lote', () => {
  it('mostra o resumo, o motivo de cada linha e tira a linha pela numeração do texto', () => {
    const onRemove = vi.fn()
    const onCreate = vi.fn()
    render(<BatchReviewTable review={review} toSave={1} busy={false} onRemove={onRemove} onCreate={onCreate} />)

    expect(screen.getByText('1 · Vai ser cadastrado')).toBeTruthy()
    expect(screen.getByText(/ana@x\.com · \+55 \(44\) 99999-8888/)).toBeTruthy()
    expect(screen.getByText('1 · Inválido')).toBeTruthy()
    expect(screen.getByText('Linha sem e-mail')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Tirar a linha 2 da lista' }))
    expect(onRemove).toHaveBeenCalledWith(2)
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar 1' }))
    expect(onCreate).toHaveBeenCalled()
  })

  it('no celular, o motivo aparece inteiro numa linha própria, sem corte (ZC-57)', () => {
    render(<BatchReviewTable review={review} toSave={1} busy={false} onRemove={vi.fn()} onCreate={vi.fn()} />)
    const [valida, invalida] = screen.getAllByTestId('lote-linha')
    expect(invalida!.classList.contains('sm:h-14')).toBe(true)
    expect(invalida!.classList.contains('h-14')).toBe(false)
    const motivo = invalida!.querySelector('[data-testid="lote-motivo"]')!
    expect(motivo.textContent).toBe('Linha sem e-mail')
    expect(motivo.classList.contains('truncate')).toBe(false)
    expect(motivo.classList.contains('sm:truncate')).toBe(true)
    expect(motivo.classList.contains('max-sm:col-span-2')).toBe(true)
    // Sem motivo, a linha extra não ocupa espaço no celular.
    expect(valida!.querySelector('[data-testid="lote-motivo"]')!.classList.contains('max-sm:hidden')).toBe(true)
  })

  it('sem ninguém para gravar, o botão de cadastrar fica desabilitado', () => {
    render(<BatchReviewTable review={review} toSave={0} busy={false} onRemove={vi.fn()} onCreate={vi.fn()} />)
    expect((screen.getByRole('button', { name: 'Ninguém para cadastrar' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
