/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Switch } from '@/components/zaturno/switch'

afterEach(cleanup)

/** Revisão do PR #230: o rótulo nomeia o interruptor sem a tela repetir o texto em aria-label. */
describe('Switch: nome acessível', () => {
    it('rótulo escondido nomeia o interruptor', () => {
        render(<Switch label="Mostrar Compras na ficha" isLabelHidden />)
        expect(screen.getByRole('switch', { name: 'Mostrar Compras na ficha' })).toBeTruthy()
    })

    it('aria-label próprio da tela continua valendo', () => {
        render(<Switch label="Ativo" aria-label="Desativar público Clientes VIP" />)
        expect(screen.getByRole('switch', { name: 'Desativar público Clientes VIP' })).toBeTruthy()
    })
})
