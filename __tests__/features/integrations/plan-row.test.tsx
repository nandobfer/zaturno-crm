/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { PlanDto } from '@/features/plans/types'

import { PlanRow } from '@nandobfer/integracoes/planos/react'
import { planSummary } from '@/features/plans/utils/plan-list'

/** ZC-76: a linha é do módulo `/planos` da biblioteca; o resumo (preços e benefícios) é do Zaturno. */

afterEach(cleanup)

const plan = { id: 'p1', nome: 'Profissional para equipes grandes', padrao: false, destaque: true, ativo: true, beneficios: ['a', 'b'], precoMensal: 0, precoAnualTotal: 0 } as unknown as PlanDto

describe('PlanRow — lista de planos no celular (ZC-57)', () => {
  it('o nome não é cortado no celular e as ações descem para uma linha própria', () => {
    render(<PlanRow plan={plan} summary={planSummary(plan)} canEdit canRemove onToggle={vi.fn()} onEdit={vi.fn()} onRemove={vi.fn()} />)
    const row = screen.getByTestId('plan-row')
    expect(row.classList.contains('max-sm:flex-wrap')).toBe(true)
    const name = screen.getByText('Profissional para equipes grandes')
    expect(name.classList.contains('truncate')).toBe(false)
    expect(name.classList.contains('sm:truncate')).toBe(true)
    const actions = screen.getByTestId('plan-row-actions')
    expect(actions.classList.contains('max-sm:w-full')).toBe(true)
    expect(actions.classList.contains('max-sm:justify-end')).toBe(true)
  })

  it('as ações continuam funcionando', () => {
    const onEdit = vi.fn()
    render(<PlanRow plan={plan} summary={planSummary(plan)} canEdit canRemove onToggle={vi.fn()} onEdit={onEdit} onRemove={vi.fn()} />)
    fireEvent.click(within(screen.getByTestId('plan-row-actions')).getByRole('button', { name: 'Editar o plano Profissional para equipes grandes' }))
    expect(onEdit).toHaveBeenCalled()
  })
})
