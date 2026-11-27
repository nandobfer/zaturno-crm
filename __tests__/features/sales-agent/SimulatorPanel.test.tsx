/** @vitest-environment happy-dom */

import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { SimulatorPanel } from '@/features/sales-agent/components/simulator/SimulatorPanel'
import type { SimulateResult } from '@/features/sales-agent/services/simulator-service'
import { EMPTY_STATE, type JevTrace } from '@/features/sales-agent/engine/types'
import { QUOTE_DOCUMENT } from '../../helpers/simulated-quote'

const result = (jev: JevTrace | null, cotacao: SimulateResult['cotacao'] = null): SimulateResult => ({
  mensagens: [],
  estado: EMPTY_STATE,
  memorias: [],
  cotacao,
  passagem: null,
  painel: {
    segmento: 'recorrente',
    grupo: 'jogadas',
    perfilIndisponivel: false,
    qualificadas: [],
    considerados: [],
    jogadas: [],
    gatilho: null,
    erro: null,
    ferramentas: [
      { ferramenta: 'buscar_produtos', entrada: '"pneu"', resultado: 'nenhum produto', em: '1' },
      { ferramenta: 'decisao_jev', entrada: 'pontos fixos do turno', resultado: 'jev-1.13.0 · …', em: '2' },
    ],
    jev,
  },
})

describe('SimulatorPanel — decisões do JEV', () => {
  it('mostra a versão, o que foi aplicado e cada pergunta com a faixa; o registro não aparece entre as buscas', () => {
    render(
      <SimulatorPanel
        onOpenQuote={vi.fn()}
        result={result({
          modelo: 'jev-1.13.0',
          aplicado: 'Passou por Pedido de preço',
          falha: null,
          respostas: [
            { id: 'pede_preco', rotulo: 'Pede preço', valor: 0.82, faixa: 'sim' },
            { id: 'pede_pessoa', rotulo: 'Pede uma pessoa', valor: 0.45, faixa: 'incerto' },
            { id: 'pede_cotacao', rotulo: 'Pede cotação', valor: 0.04, faixa: 'nao' },
          ],
        })}
      />,
    )
    expect(screen.getByText('Decisões do JEV')).toBeTruthy()
    expect(screen.getByText('jev-1.13.0')).toBeTruthy()
    expect(screen.getByText('Passou por Pedido de preço')).toBeTruthy()
    const list = screen.getByRole('list', { name: 'Perguntas ao JEV' })
    expect(list.querySelectorAll('li')).toHaveLength(3)
    expect(screen.getByText('82%')).toBeTruthy()
    expect(screen.getByText('incerto').getAttribute('data-faixa')).toBe('incerto')
    expect(screen.getByText('não').getAttribute('data-faixa')).toBe('nao')
    expect(screen.queryByText(/pontos fixos do turno/)).toBeNull()
  })

  it('falha do JEV: mostra o motivo e que valeu o modelo', () => {
    render(<SimulatorPanel onOpenQuote={vi.fn()} result={result({ modelo: null, aplicado: 'JEV indisponível: valeu o modelo', falha: 'O JEV não respondeu a tempo', respostas: [] })} />)
    expect(screen.getByText('JEV indisponível: valeu o modelo')).toBeTruthy()
    expect(screen.getByText('O JEV não respondeu a tempo')).toBeTruthy()
  })

  it('JEV desligado: sem o bloco', () => {
    render(<SimulatorPanel onOpenQuote={vi.fn()} result={result(null)} />)
    expect(screen.queryByText('Decisões do JEV')).toBeNull()
  })
})

describe('SimulatorPanel — cotação que seria enviada', () => {
  it('bloco compacto: itens, validade, total e "Ver cotação" abre a prévia', () => {
    const onOpenQuote = vi.fn()
    const cotacao = { itens: [{ productId: 'p1', nome: 'Meteor 350', quantidade: 1, precoUnitario: 24000, precoTabela: 24990, subtotal: 24000, oferta: 'Semana Royal' }], total: 24000, economia: 990, documento: QUOTE_DOCUMENT }
    render(<SimulatorPanel onOpenQuote={onOpenQuote} result={result(null, cotacao)} />)
    expect(screen.getByText('Cotação que seria enviada')).toBeTruthy()
    expect(screen.getByText(/1 item · Válida até 26\/10\/2026/)).toBeTruthy()
    expect(screen.queryByText(/Meteor 350/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Ver cotação/ }))
    expect(onOpenQuote).toHaveBeenCalledWith(QUOTE_DOCUMENT)
  })

  it('sem cotação: sem o bloco', () => {
    render(<SimulatorPanel onOpenQuote={vi.fn()} result={result(null)} />)
    expect(screen.queryByText('Cotação que seria enviada')).toBeNull()
  })
})

describe('SimulatorPanel — mensagens de robô (ZC-69)', () => {
  it('robô ignorado: mostra o bloco com o motivo e a checagem na trilha', () => {
    const base = result(null)
    const robo = { ignorada: true, motivo: 'nao_suportada' as const, ia: null }
    render(<SimulatorPanel onOpenQuote={vi.fn()} result={{ ...base, painel: { ...base.painel, robo, ferramentas: [{ ferramenta: 'checagem_robo', entrada: 'mensagem do cliente', resultado: 'Não respondeu: remetente automático (mensagem de botão ou lista)', em: '1' }] } }} />)
    expect(screen.getByText('Não respondeu: remetente automático')).toBeTruthy()
    expect(screen.getAllByText(/mensagem de botão ou lista/).length).toBeGreaterThan(0)
    expect(screen.getByText(/Checagem de robô/)).toBeTruthy()
  })

  it('mensagem liberada não mostra o bloco de robô', () => {
    const base = result(null)
    render(<SimulatorPanel onOpenQuote={vi.fn()} result={{ ...base, painel: { ...base.painel, robo: { ignorada: false, motivo: null, ia: null } } }} />)
    expect(screen.queryByText('Não respondeu: remetente automático')).toBeNull()
  })
})
