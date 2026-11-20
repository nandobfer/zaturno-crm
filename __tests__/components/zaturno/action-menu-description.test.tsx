/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FileSpreadsheet } from 'lucide-react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { ActionMenu } from '@/components/zaturno/action-menu'

afterEach(cleanup)

const open = async () => {
    const trigger = screen.getByRole('button', { name: 'Exportar' })
    await act(async () => {
        fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: 'mouse' })
    })
}

/** Adaptação do CRM (ADR 0005, #191): descrição por opção e cabeçalho, para os menus de exportar e importar. */
describe('ActionMenu com descrição e cabeçalho', () => {
    it('mostra o cabeçalho, o rótulo com a descrição e executa a opção', async () => {
        const onSelect = vi.fn()
        render(
            <ActionMenu
                header="Exportar 120 clientes do filtro"
                width="18rem"
                trigger={<button type="button">Exportar</button>}
                items={[{ label: 'Planilha completa', icon: FileSpreadsheet, description: 'Cadastro e compras', onSelect }]}
            />,
        )
        await open()
        expect(screen.getByText('Exportar 120 clientes do filtro')).toBeTruthy()
        const item = screen.getByRole('menuitem', { name: /Planilha completa/ })
        expect(item.textContent).toContain('Cadastro e compras')
        expect(item.querySelector('svg')?.getAttribute('class')).toContain('text-icon-brand')
        await act(async () => fireEvent.click(item))
        expect(onSelect).toHaveBeenCalled()
    })

    it('opção desabilitada continua mostrando o motivo na descrição', async () => {
        render(
            <ActionMenu
                trigger={<button type="button">Exportar</button>}
                items={[{ label: 'Lista para campanha', description: 'Até 5.000 clientes: refine os filtros', disabled: true, onSelect: vi.fn() }]}
            />,
        )
        await open()
        const item = screen.getByRole('menuitem', { name: /Lista para campanha/ })
        expect(item.hasAttribute('data-disabled')).toBe(true)
        expect(item.textContent).toContain('refine os filtros')
    })
})
