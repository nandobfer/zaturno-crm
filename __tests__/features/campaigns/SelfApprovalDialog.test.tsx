/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { SelfApprovalDialog } from '@/features/campaigns/components/review/SelfApprovalDialog'
import { CampaignHistory } from '@/features/campaigns/components/detail/CampaignHistory'

afterEach(() => cleanup())

describe('autoaprovação', () => {
  it('pergunta primeiro; depois exige a justificativa (mesmo schema da API) antes de aprovar', async () => {
    const onConfirm = vi.fn()
    render(<SelfApprovalDialog open onOpenChange={vi.fn()} pending={false} onConfirm={onConfirm} />)
    expect(screen.getByText('Você que criou essa campanha, tem certeza que deseja aprovar?')).toBeTruthy()
    expect(screen.queryByLabelText(/^Justificativa/)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Sim, quero aprovar' }))
    const field = await screen.findByLabelText(/^Justificativa/)
    fireEvent.click(screen.getByRole('button', { name: 'Aprovar e agendar' }))
    expect(await screen.findByText(/Informe a justificativa com ao menos 10 caracteres/)).toBeTruthy()
    expect(onConfirm).not.toHaveBeenCalled()

    fireEvent.change(field, { target: { value: 'Gerente de férias, campanha urgente' } })
    fireEvent.click(screen.getByRole('button', { name: 'Aprovar e agendar' }))
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith('Gerente de férias, campanha urgente'))
  })

  it('histórico mostra cada passo com quem fez, quando e a justificativa', () => {
    render(
      <CampaignHistory
        items={[
          { acao: 'criar', label: 'Criada', userNome: 'Ana', observacao: null, em: '2026-10-01T13:00:00.000Z' },
          { acao: 'devolver', label: 'Devolvida', userNome: 'Bruno', observacao: 'Ajustar o público', em: '2026-10-02T13:00:00.000Z' },
          { acao: 'autoaprovar', label: 'Autoaprovada', userNome: 'Ana', observacao: 'Urgente', em: '2026-10-03T13:00:00.000Z' },
        ]}
      />,
    )
    const list = screen.getByRole('list', { name: 'Histórico da campanha' })
    expect(list.textContent).toContain('Devolvida por Bruno')
    expect(list.textContent).toContain('Observação: Ajustar o público')
    expect(list.textContent).toContain('Justificativa: Urgente')
  })
})
