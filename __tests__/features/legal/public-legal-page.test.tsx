/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { PublicLegalPage } from '@/features/legal/components/PublicLegalPage'
import { PAGE_GUTTER_X } from '@/components/crm/page-gutter'

afterEach(() => cleanup())

const legal = { versao: 4, publicadoEm: '2026-11-21T12:00:00.000Z', publicadoPor: 'u', publicadoPorNome: 'Ana', notas: '', termosDeUso: '# Regras\n\nUse com **cuidado**.\n\n<script>alert(1)</script>', politicaPrivacidade: '# Dados' }

describe('/termos e /privacidade (ZC-9)', () => {
  it('mostra a versão vigente em Markdown, sem HTML cru, no tema escuro da plataforma', () => {
    const { container } = render(<PublicLegalPage title="Termos de uso" legal={legal} pick="termosDeUso" />)
    expect(screen.getByRole('heading', { level: 1, name: 'Termos de uso' })).toBeTruthy()
    expect(screen.getByText('Versão 4, publicada em 21/11/2026.')).toBeTruthy()
    expect(screen.getByText('cuidado').tagName).toBe('STRONG')
    expect(container.querySelector('script')).toBeNull()
    const main = container.querySelector('main')!
    expect([main.getAttribute('data-theme'), main.getAttribute('data-brand')]).toEqual(['dark', 'zaturno'])
    expect(screen.getByRole('link', { name: 'Política de privacidade' }).getAttribute('href')).toBe('/privacidade')
    expect(screen.getByRole('link', { name: 'Exclusão de dados' }).getAttribute('href')).toBe('/exclusao-de-dados')
  })

  it('respiro lateral padrão do sistema na largura toda e o logo leva à página de apresentação', () => {
    const { container } = render(<PublicLegalPage title="Termos de uso" legal={legal} pick="termosDeUso" />)
    const main = container.querySelector('main')!
    for (const cls of PAGE_GUTTER_X.split(' ')) expect(main.classList.contains(cls)).toBe(true)
    expect(container.innerHTML).not.toMatch(/max-w-3xl|sm:px-600/)
    expect(screen.getByRole('link', { name: 'Zaturno CRM: página inicial' }).getAttribute('href')).toBe('/')
  })

  it('sem versão publicada: "Documento ainda não publicado."', () => {
    render(<PublicLegalPage title="Política de privacidade" legal={null} pick="politicaPrivacidade" />)
    expect(screen.getByText('Documento ainda não publicado.')).toBeTruthy()
  })
})
