/** @vitest-environment happy-dom */

import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../helpers/framer-motion'

/**
 * App instalado (ZC-49, `viewport-fit=cover`): quem encosta na borda da tela recua o notch e a barra de gestos. Contrato
 * de classe — a medida real só se confere no aparelho (ver `aicontext/modules/pwa.md`).
 */

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/conversations/utils/media-display', () => ({ bubbleMediaSrc: () => '/foto.jpg', messageMediaSrc: () => '/foto.jpg?download=1' }))

import { Drawer } from '@/components/zaturno/drawer'
import { Modal } from '@/components/zaturno/modal'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { BulkActionBar } from '@/components/bulk/BulkActionBar'
import { MediaViewer } from '@/features/conversations/components/MediaViewer'
import type { MessageDto } from '@/features/conversations/types'

afterEach(cleanup)

describe('utilitários safe-area* (globals.css)', () => {
  it('cada lado lê o recuo do sistema, com 0 fora do app instalado', () => {
    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8')
    const utility = (name: string) => css.match(new RegExp(`@utility ${name} \\{([^}]*)\\}`))?.[1] ?? ''
    expect(utility('safe-area-t')).toContain('padding-top: env(safe-area-inset-top, 0px)')
    expect(utility('safe-area-b')).toContain('padding-bottom: env(safe-area-inset-bottom, 0px)')
    expect(utility('safe-area-l')).toContain('padding-left: env(safe-area-inset-left, 0px)')
    expect(utility('safe-area-r')).toContain('padding-right: env(safe-area-inset-right, 0px)')
    expect(utility('safe-area-x')).toMatch(/padding-left: env\(safe-area-inset-left, 0px\);\s*padding-right: env\(safe-area-inset-right, 0px\)/)
    expect(utility('safe-area-y')).toMatch(/padding-top: env\(safe-area-inset-top, 0px\);\s*padding-bottom: env\(safe-area-inset-bottom, 0px\)/)
    expect(utility('safe-area')).toContain('env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px)')
  })
})

describe('componentes encostados na borda', () => {
  it('Drawer do DS: topo e base sempre; o lado de onde entra', async () => {
    render(<Drawer open title="Filtros" side="right"><p>conteúdo</p></Drawer>)
    await act(async () => {})
    const right = screen.getByRole('dialog', { name: 'Filtros' })
    for (const name of ['safe-area-y', 'safe-area-r']) expect(right.classList.contains(name)).toBe(true)
    expect(right.classList.contains('safe-area-l')).toBe(false)
    cleanup()

    render(<Drawer open title="Menu" side="left"><p>conteúdo</p></Drawer>)
    await act(async () => {})
    const left = screen.getByRole('dialog', { name: 'Menu' })
    for (const name of ['safe-area-y', 'safe-area-l']) expect(left.classList.contains(name)).toBe(true)
  })

  it('Modal do DS: a altura máxima desconta o notch e a barra de gestos', async () => {
    render(<Modal open title="Detalhes"><p>conteúdo</p></Modal>)
    await act(async () => {})
    expect(screen.getByRole('dialog', { name: 'Detalhes' }).className).toContain('max-h-[calc(100dvh-2rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))]')
  })

  it('Sheet: o padding do lado encostado soma o recuo', () => {
    const expected = {
      top: ['pt-[calc(1.5rem+env(safe-area-inset-top,0px))]'],
      bottom: ['pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]'],
      left: ['pt-[calc(1.5rem+env(safe-area-inset-top,0px))]', 'pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]', 'pl-[calc(1.5rem+env(safe-area-inset-left,0px))]'],
      right: ['pt-[calc(1.5rem+env(safe-area-inset-top,0px))]', 'pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]', 'pr-[calc(1.5rem+env(safe-area-inset-right,0px))]'],
    } as const
    for (const [side, classes] of Object.entries(expected) as Array<[keyof typeof expected, readonly string[]]>) {
      render(
        <Sheet open>
          <SheetContent side={side} aria-describedby={undefined}>
            <SheetTitle>Painel {side}</SheetTitle>
          </SheetContent>
        </Sheet>,
      )
      const dialog = screen.getByRole('dialog', { name: `Painel ${side}` })
      for (const name of classes) expect(dialog.classList.contains(name)).toBe(true)
      cleanup()
    }
  })

  it('barra de ações em lote: os 16px contam a partir da barra de gestos', () => {
    render(
      <BulkActionBar count={2} label={{ singular: 'lead selecionado', plural: 'leads selecionados' }} ariaLabel="Ações em lote" onClear={() => {}}>
        <button type="button">Mover</button>
      </BulkActionBar>,
    )
    const bar = screen.getByRole('region', { name: 'Ações em lote' })
    expect(bar.classList.contains('bottom-[calc(1rem+env(safe-area-inset-bottom,0px))]')).toBe(true)
    expect(bar.classList.contains('bottom-4')).toBe(false)
  })

  it('visualizador de mídia em tela cheia: fechar e baixar fora do notch e da barra de gestos', () => {
    const photo = { id: 'm1', direcao: 'entrada', em: '2026-11-20T10:00:00.000Z', conteudo: { midia: { mediaType: 'image' } } } as unknown as MessageDto
    render(<MediaViewer conversationId="c1" items={[photo]} openId="m1" onOpenChange={() => {}} contactName="Maria" />)
    const viewer = screen.getByRole('dialog', { name: 'Maria' })
    expect(viewer.classList.contains('safe-area')).toBe(true)
    expect(viewer.contains(screen.getByRole('button', { name: 'Fechar' }))).toBe(true)
  })
})
