/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())
const mocks = vi.hoisted(() => ({ mutateAsync: vi.fn() }))
vi.mock('@/features/products/hooks/useProducts', () => ({ useDeleteProduct: () => ({ mutateAsync: mocks.mutateAsync }) }))

import { ProductDeleteDialog } from '@/features/products/components/ProductDeleteDialog'
import type { ProductDto } from '@/features/products/types'

afterEach(cleanup)

const product = (ofertas = 0) => ({ id: 'p1', nome: 'Pneu 185', ofertas }) as unknown as ProductDto

/** Revisão do PR #230: a falha na exclusão mostra uma mensagem específica na confirmação (o motivo vem no toast do hook). */
describe('ProductDeleteDialog', () => {
    it('falha ao excluir: mensagem específica e o diálogo continua aberto', async () => {
        mocks.mutateAsync.mockRejectedValueOnce(new Error('falhou'))
        const onDeleted = vi.fn()
        render(<ProductDeleteDialog product={product()} onOpenChange={vi.fn()} onDeleted={onDeleted} />)
        await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Excluir produto' })))
        expect(screen.getByText('Não foi possível excluir o produto. Tente de novo.')).toBeTruthy()
        expect(onDeleted).not.toHaveBeenCalled()
    })

    it('produto em oferta: aviso no lugar da confirmação, sem botão de excluir', async () => {
        render(<ProductDeleteDialog product={product(2)} onOpenChange={vi.fn()} />)
        await act(async () => {})
        expect(screen.getByText(/está em 2 ofertas e não pode ser excluído/)).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Excluir produto' })).toBeNull()
    })
})
