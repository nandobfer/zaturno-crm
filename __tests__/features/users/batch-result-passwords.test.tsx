/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('@/features/users/hooks/useBatchCreate', () => ({ useRetryBatch: () => ({ mutateAsync: vi.fn(), isPending: false }) }))

import { BatchResultPanel } from '@/features/users/components/batch-create/BatchResultPanel'

afterEach(cleanup)

const input = { texto: 'x', cargos: ['c'], empresas: [] }

describe('resultado do cadastro em lote', () => {
  it('mostra a senha temporária de cada usuário criado, com o aviso de que aparece uma única vez', () => {
    const result = {
      lote: 'l1',
      criados: [
        { email: 'ana@x.com', senhaTemporaria: 'AbcDef234567' },
        { email: 'carla@x.com', senhaTemporaria: 'XyzWvu765432' },
      ],
      falhos: [],
      ignorados: [],
    }
    render(<BatchResultPanel result={result} input={input} onRestart={vi.fn()} />)
    expect(screen.getByTestId('lote-resumo').textContent).toContain('2 usuário(s) cadastrado(s)')
    expect(screen.getByText('Senhas temporárias — exibidas uma única vez')).toBeTruthy()
    expect(screen.getAllByTestId('lote-senha').map((el) => el.textContent)).toEqual(['AbcDef234567', 'XyzWvu765432'])
    expect(screen.getByRole('button', { name: 'Copiar a senha de ana@x.com' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Copiar todas/ })).toBeTruthy()
  })

  it('ninguém criado: sem bloco de senhas', () => {
    render(<BatchResultPanel result={{ lote: 'l1', criados: [], falhos: [], ignorados: [] }} input={input} onRestart={vi.fn()} />)
    expect(screen.queryByTestId('lote-senhas')).toBeNull()
  })
})
