/** @vitest-environment happy-dom */

import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }))
vi.mock('@/features/clients/hooks/useMemories', () => ({ useMemoryMutation: () => ({ mutate: vi.fn() }) }))

import { MemoriesSection } from '@/features/clients/components/profile/MemoriesSection'
import type { MemoryDto } from '@/features/clients/types'

const semEspacos = '1'.repeat(160)
const memoria = (id: string, texto: string, ativa: boolean): MemoryDto => ({
  id,
  texto,
  ativa,
  arquivadaEm: ativa ? null : '2026-10-20T10:00:00Z',
  criadaEm: '2026-10-10T10:00:00Z',
  autor: 'Ana',
})

describe('MemoriesSection — texto longo sem espaços (#135)', () => {
  it('quebra a memória ativa dentro do card e mantém o botão de arquivar', () => {
    render(<MemoriesSection clientId="c1" memories={[memoria('m1', semEspacos, true)]} canEdit />)
    const texto = screen.getByText(semEspacos)
    expect(texto.classList.contains('break-words')).toBe(true)
    expect(texto.classList.contains('min-w-0')).toBe(true)
    expect(screen.getByRole('button', { name: 'Arquivar memória' })).toBeTruthy()
  })

  it('quebra a memória arquivada dentro do card e mantém o Restaurar', () => {
    render(<MemoriesSection clientId="c1" memories={[memoria('m2', semEspacos, false)]} canEdit />)
    const texto = screen.getByText(semEspacos)
    expect(texto.classList.contains('break-words')).toBe(true)
    expect(texto.classList.contains('min-w-0')).toBe(true)
    expect(screen.getByRole('button', { name: /Restaurar/ })).toBeTruthy()
  })
})
