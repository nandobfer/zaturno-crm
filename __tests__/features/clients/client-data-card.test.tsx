/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { ClientProfileDto } from '@/features/clients/types'

// Ações do card com testes próprios: aqui só importa o que o card mostra.
vi.mock('@/features/clients/components/ClientBranchField', () => ({ ClientBranchButton: () => null }))
vi.mock('@/features/clients/components/ClientHistoryDialog', () => ({ ClientHistoryDialog: () => null }))

import { ClientDataCard } from '@/features/clients/components/page/ClientDataCard'

const client = (over: Partial<ClientProfileDto>) => ({
  id: 'c1', razaoSocial: 'QA Teste Ltda', nomeFantasia: null, documento: null, tipoPessoa: 'pj',
  cidade: null, uf: null, filialId: null, filialNome: null, endereco: null, email: null,
  vendedorId: null, vendedorNome: null, ...over,
}) as unknown as ClientProfileDto

const valueOf = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent

afterEach(() => cleanup())

describe('card "Dados do cliente": vendedor igual ao cabeçalho (issue #136)', () => {
  it('sem vendedor: "Bolsão", não "Não informado"', () => {
    render(<ClientDataCard client={client({})} />)
    expect(valueOf('Vendedor')).toBe('Bolsão')
  })

  it('com vendedor: o nome', () => {
    render(<ClientDataCard client={client({ vendedorId: 'u1', vendedorNome: 'Ana' })} />)
    expect(valueOf('Vendedor')).toBe('Ana')
  })

  it('vendedor sem perfil: "Vendedor sem acesso"', () => {
    render(<ClientDataCard client={client({ vendedorId: 'u1', vendedorNome: null })} />)
    expect(valueOf('Vendedor')).toBe('Vendedor sem acesso')
  })

  it('os demais campos vazios continuam "Não informado"', () => {
    render(<ClientDataCard client={client({})} />)
    expect(valueOf('E-mail')).toBe('Não informado')
  })
})
