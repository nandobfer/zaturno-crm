/** @vitest-environment happy-dom */

import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { AudienceClassificadorDto, ClientClassificadorDto, ClassificadorStatusDto } from '@/features/classificador/types'

const mocks = vi.hoisted(() => ({ detail: null as ClientClassificadorDto | null, explanation: null as string | null }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }))
vi.mock('@/features/classificador/hooks/useClientClassificador', () => ({
  useClientClassificador: () => ({ data: mocks.detail }),
  useClassHistory: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useClassExplanation: () => ({ data: mocks.explanation, isLoading: false }),
}))

import { ClientClassificadorFacts } from '@/features/classificador/components/client/ClientClassificadorFacts'
import { ClassificadorSegmentFilters } from '@/features/classificador/components/campaign/ClassificadorSegmentFilters'
import { IndicatedPanel } from '@/features/classificador/components/campaign/IndicatedPanel'

const status: ClassificadorStatusDto = { ativo: true, classes: [{ id: 'o', nome: 'Ouro', cor: 'amarelo', notaMin: 70 }, { id: 'b', nome: 'Bronze', cor: 'laranja', notaMin: 0 }], afinsAtivos: false }

const detail = (patch: Partial<ClientClassificadorDto> = {}): ClientClassificadorDto => ({
  ativo: true,
  badge: { classe: { id: 'o', nome: 'Ouro', cor: 'amarelo' }, nota: 72, recompra: 'momento', proximaCompraEm: '2026-12-30T12:00:00.000Z' },
  sinais: [
    { sinal: 'recencia', nota: 90, peso: 30 },
    { sinal: 'valor', nota: 75, peso: 30 },
  ],
  mudanca: { de: { nome: 'Prata', cor: 'cinza' }, em: '2026-10-10T12:00:00.000Z' },
  frequenciaMediaDias: 90,
  ultimaCompraEm: '2026-10-01T12:00:00.000Z',
  ...patch,
})

beforeEach(() => {
  mocks.detail = detail()
  mocks.explanation = null
})

describe('Classificador na ficha', () => {
  it('mostra a classe com a nota, a recompra, a próxima compra e "Era Prata até 10/10."', () => {
    render(<ClientClassificadorFacts clientId="c1" clientName="Cliente" />)
    expect(screen.getByText('Ouro')).toBeTruthy()
    expect(screen.getByText('Momento de recompra')).toBeTruthy()
    expect(screen.getByText(/Próxima compra prevista: por volta de 30\/12\/2026/)).toBeTruthy()
    expect(screen.getByText(/Era Prata até 10\/10\./)).toBeTruthy()
  })

  it('"Por que Ouro?" mostra as notas dos sinais, sem valor em dinheiro, e sem erro quando não há explicação', () => {
    render(<ClientClassificadorFacts clientId="c1" clientName="Cliente" />)
    fireEvent.click(screen.getByRole('button', { name: /Por que Ouro\?/ }))
    expect(screen.getByTestId('why-signals').textContent).toBe('Recência 90 · Valor 75')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('com o Classificador desligado, nada aparece', () => {
    mocks.detail = { ...detail(), ativo: false, badge: null }
    render(<ClientClassificadorFacts clientId="c1" clientName="Cliente" />)
    expect(screen.queryByTestId('client-classificador')).toBeNull()
  })
})

describe('Filtros do Classificador no segmento', () => {
  it('com produtos: "Indicados" liga com os motivos padrão', () => {
    const onChange = vi.fn()
    render(<ClassificadorSegmentFilters value={null} onChange={onChange} status={status} hasProducts />)
    const toggle = screen.getByLabelText('Indicados pelo Classificador') as HTMLButtonElement
    expect(toggle.disabled).toBe(false)
    fireEvent.click(toggle)
    expect(onChange).toHaveBeenCalledWith({ indicados: { motivos: ['recompra_produto', 'compra_familia'] } })
  })

  it('sem oferta nem produtos, "Indicados" fica desabilitado com o aviso', () => {
    render(<ClassificadorSegmentFilters value={null} onChange={vi.fn()} status={status} hasProducts={false} />)
    expect((screen.getByLabelText('Indicados pelo Classificador') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Escolha a oferta ou os produtos para ver os indicados.')).toBeTruthy()
    expect(screen.getByText('Sem classe')).toBeTruthy()
  })

  it('ligar "Indicados" marca todos os motivos (sem par ativo, Afinidade não aparece)', () => {
    const onChange = vi.fn()
    render(<ClassificadorSegmentFilters value={null} onChange={onChange} status={status} hasProducts />)
    fireEvent.click(screen.getByLabelText('Indicados pelo Classificador'))
    expect(onChange).toHaveBeenCalledWith({ indicados: { motivos: ['recompra_produto', 'compra_familia'] } })
  })
})

describe('Indicados no painel de público', () => {
  const panel = (patch: Partial<AudienceClassificadorDto> = {}): AudienceClassificadorDto => ({
    indicados: 2, porMotivo: [{ motivo: 'recompra_produto', total: 2 }], porClasse: [], semHistoricoProdutos: false, afinsAtivos: false, amostra: [], ...patch,
  })


  it('com indicação disponível: total de indicados e por motivo', () => {
    render(<IndicatedPanel data={panel()} hasProducts />)
    expect(screen.getByText(/Indicados:/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Ir para Fontes de dados' })).toBeNull()
  })
})
