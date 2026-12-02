/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { PublicDataDeletionPage } from '@/features/legal/components/PublicDataDeletionPage'
import { DeleteAccountSection } from '@/features/users/components/profile/DeleteAccountSection'
import { PAGE_GUTTER_X } from '@/components/crm/page-gutter'

afterEach(() => cleanup())

describe('/exclusao-de-dados (ZC-80)', () => {
  it('página pública no clima escuro, com o logo para / e os links dos documentos', () => {
    const { container } = render(<PublicDataDeletionPage />)
    expect(screen.getByRole('heading', { level: 1, name: 'Exclusão de conta e de dados' })).toBeTruthy()
    const main = container.querySelector('main')!
    expect([main.getAttribute('data-theme'), main.getAttribute('data-brand')]).toEqual(['dark', 'zaturno'])
    for (const cls of PAGE_GUTTER_X.split(' ')) expect(main.classList.contains(cls)).toBe(true)
    expect(screen.getByRole('link', { name: 'Zaturno CRM: página inicial' }).getAttribute('href')).toBe('/')
    const nav = within(screen.getByRole('navigation', { name: 'Documentos' }))
    expect(nav.getByRole('link', { name: 'Termos de uso' }).getAttribute('href')).toBe('/termos')
    expect(nav.getByRole('link', { name: 'Política de privacidade' }).getAttribute('href')).toBe('/privacidade')
  })

  it('passo a passo desde Meu perfil › Segurança, prazo e canal de contato; mailto sem e-mail de conta', () => {
    render(<PublicDataDeletionPage />)
    const passos = within(screen.getByRole('list', { name: 'Como solicitar a exclusão' })).getAllByRole('listitem')
    expect(passos).toHaveLength(4)
    expect(screen.getByRole('link', { name: 'Abrir Meu perfil › Segurança' }).getAttribute('href')).toBe('/perfil/seguranca')
    expect(screen.getByText(/em até 15 dias/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'contato@zaturno.com.br' }).getAttribute('href')).toBe('mailto:contato@zaturno.com.br')
    const mailto = decodeURIComponent(screen.getByRole('link', { name: 'Solicitar exclusão por e-mail' }).getAttribute('href')!)
    expect(mailto).toContain('(informe o e-mail cadastrado)')
    expect(screen.getByText('Ação irreversível')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'O que é preservado' })).toBeTruthy()
  })
})

describe('DeleteAccountSection no Meu perfil (ZC-80)', () => {
  it('só informa e leva ao pedido: nenhum botão apaga a conta', () => {
    const { container } = render(<DeleteAccountSection variant="perfil" email="ana@acme.com" />)
    expect(screen.getByRole('heading', { name: 'Excluir conta' })).toBeTruthy()
    expect(container.querySelectorAll('button')).toHaveLength(0)
    expect(container.querySelector('form')).toBeNull()
    // No perfil a pessoa já está em Segurança: o passo de abrir a tela fica só na página pública.
    expect(within(screen.getByRole('list', { name: 'Como solicitar a exclusão' })).getAllByRole('listitem')).toHaveLength(3)
    expect(screen.queryByRole('link', { name: 'Abrir Meu perfil › Segurança' })).toBeNull()
    expect(container.querySelector('[data-guide="perfil.excluir-conta"]')).toBeTruthy()
  })
})
