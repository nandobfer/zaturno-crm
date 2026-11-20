/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
const mocks = vi.hoisted(() => ({ mutateAsync: vi.fn() }))
vi.mock('@/features/offers/hooks/useOffers', () => ({ useDeleteOffer: () => ({ mutateAsync: mocks.mutateAsync }) }))

import { OfferDeleteDialog } from '@/features/offers/components/OfferDeleteDialog'
import type { OfferDto } from '@/features/offers/types'

afterEach(cleanup)

const offer = (campanhas: string[] = []) => ({ id: 'o1', nome: 'Promo outubro', campanhasVinculadas: campanhas.map((codigo) => ({ id: codigo, codigo })) }) as unknown as OfferDto

/** Exclusão da oferta na confirmação do DS (#191): falha mostra mensagem no diálogo; vinculada a campanha só avisa. */
describe('OfferDeleteDialog', () => {
    it('exclui e avisa a tela', async () => {
        mocks.mutateAsync.mockResolvedValueOnce({ removida: true })
        const onDeleted = vi.fn()
        render(<OfferDeleteDialog offer={offer()} onOpenChange={vi.fn()} onDeleted={onDeleted} />)
        await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Excluir oferta' })))
        expect(mocks.mutateAsync).toHaveBeenCalledWith('o1')
        expect(onDeleted).toHaveBeenCalled()
    })

    it('falha ao excluir: mensagem específica e o diálogo continua aberto', async () => {
        mocks.mutateAsync.mockRejectedValueOnce(new Error('falhou'))
        const onDeleted = vi.fn()
        render(<OfferDeleteDialog offer={offer()} onOpenChange={vi.fn()} onDeleted={onDeleted} />)
        await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Excluir oferta' })))
        expect(screen.getByText('Não foi possível excluir a oferta. Tente de novo.')).toBeTruthy()
        expect(onDeleted).not.toHaveBeenCalled()
    })

    it('oferta em campanha: aviso no lugar da confirmação, sem botão de excluir', async () => {
        render(<OfferDeleteDialog offer={offer(['CMP-1', 'CMP-2'])} onOpenChange={vi.fn()} />)
        await act(async () => {})
        expect(screen.getByText(/vinculada a CMP-1, CMP-2 e não pode ser excluída/)).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Excluir oferta' })).toBeNull()
    })
})
