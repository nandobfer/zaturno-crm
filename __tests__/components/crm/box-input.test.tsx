/** @vitest-environment happy-dom */

import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { Field } from '@/components/crm/field'
import { MoneyInput } from '@/components/crm/money-input'
import { DatePicker } from '@/components/crm/date-picker'

afterEach(cleanup)

/** Campos do CRM na caixa de campo do DS (#191, M5): o erro do `Field` chega à caixa e o "R$" fica dentro dela. */
describe('campos do CRM na caixa do DS', () => {
    it('MoneyInput dentro de Field com erro: caixa marcada como inválida e prefixo dentro dela', () => {
        render(
            <Field id="preco" label="Preço" error="Informe o preço.">
                <MoneyInput id="preco" value={10} onChange={() => {}} />
            </Field>,
        )
        const input = screen.getByLabelText('Preço')
        expect(input.getAttribute('aria-invalid')).toBe('true')
        const box = input.parentElement!
        expect(box.hasAttribute('data-invalid')).toBe(true)
        expect(box.textContent).toContain('R$')
    })

    it('MoneyInput sem erro: caixa sem marca de inválida', () => {
        render(
            <Field id="preco" label="Preço">
                <MoneyInput id="preco" value={10} onChange={() => {}} />
            </Field>,
        )
        expect(screen.getByLabelText('Preço').parentElement!.hasAttribute('data-invalid')).toBe(false)
    })

    it('DatePicker abre o calendário no Popover do DS e devolve a data escolhida em AAAA-MM-DD', async () => {
        const onChange = vi.fn()
        render(<DatePicker id="d" value="2026-11-04" onChange={onChange} />)
        const trigger = screen.getByRole('button', { name: /04\/11\/2026/ })
        await act(async () => fireEvent.click(trigger))
        expect(screen.getByRole('dialog', { name: 'Escolher data' })).toBeTruthy()
        await act(async () => fireEvent.click(screen.getByRole('button', { name: /10 de novembro/i })))
        expect(onChange).toHaveBeenCalledWith('2026-11-10')
    })
})
