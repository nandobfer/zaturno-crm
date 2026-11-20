/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { History, OctagonX, Play } from 'lucide-react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { Button } from '@/components/zaturno/button'
import { Modal } from '@/components/zaturno/modal'

afterEach(cleanup)

/** Adaptação do CRM (ADR 0005, #191): ícone na cor da marca à esquerda do título, decorativo (o nome continua o título). */
describe('ícone no título do modal', () => {
    it('ícone do registro aparece no título sem mudar o nome acessível', async () => {
        render(<Modal open icon="user-plus" title="Novo cliente"><p>conteúdo</p></Modal>)
        await act(async () => {})
        const svg = screen.getByRole('heading', { name: 'Novo cliente' }).querySelector('svg')
        expect(svg?.getAttribute('aria-hidden')).toBe('true')
        expect(svg?.getAttribute('class')).toContain('text-brand')
        expect(screen.getByRole('dialog', { name: 'Novo cliente' })).toBeTruthy()
    })

    it('aceita componente do lucide quando falta no registro', async () => {
        render(<Modal open icon={History} title="Histórico de alterações"><p>conteúdo</p></Modal>)
        await act(async () => {})
        expect(screen.getByRole('heading', { name: 'Histórico de alterações' }).querySelector('svg')).toBeTruthy()
    })

    it('sem icon, o título fica só com o texto', async () => {
        render(<Modal open title="Detalhes"><p>conteúdo</p></Modal>)
        await act(async () => {})
        expect(screen.getByRole('heading', { name: 'Detalhes' }).querySelector('svg')).toBeNull()
    })

    it('isDanger: ícone do título em vermelho (abortar, excluir)', async () => {
        render(<Modal open icon={OctagonX} isDanger title="Abortar CMP-1?"><p>conteúdo</p></Modal>)
        await act(async () => {})
        expect(screen.getByRole('heading', { name: 'Abortar CMP-1?' }).querySelector('svg')?.getAttribute('class')).toContain('text-icon-danger')
    })
})

/** Adaptação do CRM (ADR 0005, #191): ícone do lucide no botão enquanto o registro do DS não tem o ícone. */
describe('Button com ícone do lucide', () => {
    it('mostra o ícone decorativo antes do rótulo', () => {
        render(<Button iconBefore={Play}>Iniciar agora</Button>)
        const svg = screen.getByRole('button', { name: 'Iniciar agora' }).querySelector('svg')
        expect(svg?.getAttribute('aria-hidden')).toBe('true')
    })
})
