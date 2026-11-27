/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'

vi.mock('framer-motion', () => framerMotionMock())

import { LeadCardView, type LeadCardActions } from '@/features/funnel/components/LeadCard'
import { LeadCardDisplayProvider } from '@/features/funnel/components/card/lead-card-display'
import type { FunnelCardFieldDto, LeadCardDto } from '@/features/funnel/types'

const NOW = new Date('2026-11-25T15:00:00Z')

const card = (over: Partial<LeadCardDto> = {}): LeadCardDto => ({
  id: 'l1', clientId: 'c1', contactId: null, razaoSocial: 'Transportes Lima', tags: [], celular: null, semCliente: false, etapa: 'lead', ordem: 0, interesse: 2,
  valorCotacao: null, temCotacaoAberta: false, respondeu: true, responsavelId: 'u1', responsavelNome: 'Ana', conversationId: 'conv1', filialId: 'f', campanhaOrigemId: 'camp1',
  campanhaEncerrada: false, motivoPerda: null, ultimaMovimentacaoEm: '2026-11-20T00:00:00Z',
  documento: '12345678000190', cidade: 'Cascavel', uf: 'PR', telefone: '5545999887766', campanhaNome: 'Pneus de inverno',
  ultimaMensagemEm: '2026-11-25T13:00:00Z', janelaExpiraEm: '2026-11-26T13:00:00Z', camposFunil: {},
  ...over,
})

const FIELDS: FunnelCardFieldDto[] = [
  { chave: 'frota', rotulo: 'Veículos na frota', tipo: 'numero', colunaFonte: null },
  { chave: 'limite', rotulo: 'Limite de crédito', tipo: 'moeda', colunaFonte: null },
  { chave: 'vip', rotulo: 'Cliente VIP', tipo: 'sim_nao', colunaFonte: null },
]

const renderCard = (value: LeadCardDto, fields: FunnelCardFieldDto[] = FIELDS) =>
  render(
    <LeadCardDisplayProvider fields={fields} now={NOW}>
      <LeadCardView card={value} />
    </LeadCardDisplayProvider>,
  )

afterEach(cleanup)

describe('card do kanban (ZC-46)', () => {
  it('mostra documento, cidade/UF, telefone, campanha e a última mensagem com a janela aberta', () => {
    renderCard(card())
    expect(screen.getByText('12.345.678/0001-90')).toBeTruthy()
    expect(screen.getByText('Cascavel/PR')).toBeTruthy()
    expect(screen.getByText('Pneus de inverno')).toBeTruthy()
    expect(screen.getByLabelText('Telefone')).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Janela de 24 h aberta' })).toBeTruthy()
    expect(screen.getByText('há 2 horas')).toBeTruthy()
  })

  it('campos do card: os marcados com valor, formatados e na ordem; sem valor some', () => {
    renderCard(card({ camposFunil: { vip: true, frota: 12, outro: 'não marcado' } }))
    const block = screen.getByTestId('lead-card-fields')
    const labels = [...block.querySelectorAll('dt')].map((node) => node.textContent)
    expect(labels).toEqual(['Veículos na frota', 'Cliente VIP'])
    expect(within(block).getByText('12')).toBeTruthy()
    expect(within(block).getByText('Sim')).toBeTruthy()
    expect(within(block).queryByText('Limite de crédito')).toBeNull()
    expect(screen.queryByText('não marcado')).toBeNull()
  })

  it('sem nenhum valor (ou campo sem permissão, que não chega ao card) o bloco some', () => {
    renderCard(card({ camposFunil: {} }))
    expect(screen.queryByTestId('lead-card-fields')).toBeNull()
    cleanup()
    // Campo sem permissão: o servidor não manda a definição; o valor sozinho não aparece.
    renderCard(card({ camposFunil: { limite: 5000 } }), FIELDS.filter((def) => def.chave !== 'limite'))
    expect(screen.queryByTestId('lead-card-fields')).toBeNull()
    expect(screen.queryByText('R$ 5.000,00')).toBeNull()
  })

  it('lista e lista múltipla: cada opção num badge com o texto completo, sem "X" nem corte', () => {
    const LISTS: FunnelCardFieldDto[] = [
      { chave: 'categoria', rotulo: 'Categoria', tipo: 'lista', colunaFonte: null },
      { chave: 'segmentos', rotulo: 'Segmentos', tipo: 'lista_multipla', colunaFonte: null },
    ]
    renderCard(card({ camposFunil: { categoria: 'Empresas com grandes equipes comerciais', segmentos: ['Pneus', 'Recapagem'] } }), LISTS)
    const categoria = screen.getByRole('list', { name: 'Categoria' })
    const badge = within(categoria).getByRole('listitem')
    expect(badge.textContent).toBe('Empresas com grandes equipes comerciais')
    expect(badge.classList.contains('truncate')).toBe(false)
    expect(badge.classList.contains('whitespace-normal')).toBe(true)
    expect(badge.classList.contains('break-words')).toBe(true)
    // O campo de lista ocupa a linha inteira da grade de 2 colunas.
    expect(categoria.closest('dl > div')!.classList.contains('col-span-2')).toBe(true)
    expect(screen.getByRole('list', { name: 'Segmentos' }).closest('dl > div')!.classList.contains('col-span-2')).toBe(true)
    const segmentos = within(screen.getByRole('list', { name: 'Segmentos' })).getAllByRole('listitem').map((node) => node.textContent)
    expect(segmentos).toEqual(['Pneus', 'Recapagem'])
    expect(screen.queryByText('Pneus e Recapagem')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Remover/ })).toBeNull()
  })

  it('texto (URL longa) ocupa a linha inteira e quebra, sem corte, com o valor no title (ZC-56)', () => {
    const URL = 'https://octanesales.com.br/solucoes/inteligencia-comercial?utm_source=zaturno&utm_campaign=funil'
    renderCard(card({ camposFunil: { website: URL } }), [{ chave: 'website', rotulo: 'Website', tipo: 'texto', colunaFonte: null }])
    const block = screen.getByTestId('lead-card-fields')
    // Site vira link (ZC-68); o `dd` em volta mantém a quebra e o title.
    const value = within(block).getByRole('link').closest('dd')!
    expect(value.textContent).toContain(URL)
    expect(value.getAttribute('title')).toBe(URL)
    expect(value.classList.contains('truncate')).toBe(false)
    expect(value.classList.contains('whitespace-normal')).toBe(true)
    expect(value.classList.contains('break-words')).toBe(true)
    expect(value.closest('dl > div')!.classList.contains('col-span-2')).toBe(true)
    // O rótulo continua em uma linha.
    expect(within(block).getByText('Website').classList.contains('truncate')).toBe(true)
  })

  it('número, moeda, data e sim/não seguem na grade de 2 colunas em uma linha; o texto desce para a linha inteira', () => {
    const MIXED: FunnelCardFieldDto[] = [
      ...FIELDS,
      { chave: 'desde', rotulo: 'Cliente desde', tipo: 'data', colunaFonte: null },
      { chave: 'obs', rotulo: 'Observação', tipo: 'texto', colunaFonte: null },
    ]
    renderCard(card({ camposFunil: { frota: 12, limite: 5000, vip: true, desde: '2020-03-01', obs: 'Prefere contato pela manhã' } }), MIXED)
    const rows = [...screen.getByTestId('lead-card-fields').querySelectorAll('dl > div')]
    expect(rows.map((row) => row.querySelector('dt')!.textContent)).toEqual(['Veículos na frota', 'Limite de crédito', 'Cliente VIP', 'Cliente desde', 'Observação'])
    for (const row of rows.slice(0, 4)) {
      expect(row.classList.contains('col-span-2')).toBe(false)
      expect(row.querySelector('dd')!.classList.contains('truncate')).toBe(true)
    }
    expect(rows[4]!.classList.contains('col-span-2')).toBe(true)
    expect(rows[4]!.querySelector('dd')!.classList.contains('truncate')).toBe(false)
  })

  it('texto vazio some e, sozinho, leva o bloco junto', () => {
    renderCard(card({ camposFunil: { website: '' } }), [{ chave: 'website', rotulo: 'Website', tipo: 'texto', colunaFonte: null }])
    expect(screen.queryByTestId('lead-card-fields')).toBeNull()
  })

  it('lista múltipla vazia some e, sozinha, leva o bloco junto', () => {
    renderCard(card({ camposFunil: { segmentos: [] } }), [{ chave: 'segmentos', rotulo: 'Segmentos', tipo: 'lista_multipla', colunaFonte: null }])
    expect(screen.queryByTestId('lead-card-fields')).toBeNull()
  })

  it('lead sem cliente: selo e celular do contato, sem dados nem campos do cliente', () => {
    renderCard(card({ clientId: null, semCliente: true, celular: '5545988776655', documento: null, cidade: null, uf: null, telefone: null, camposFunil: { frota: 3 } }))
    expect(screen.getByText('Sem cliente')).toBeTruthy()
    expect(screen.queryByTestId('lead-card-fields')).toBeNull()
    expect(screen.queryByLabelText('Documento')).toBeNull()
  })

  it('janela vencida aparece fechada; sem conversa, sem indicador', () => {
    renderCard(card({ janelaExpiraEm: '2026-11-25T14:00:00Z' }))
    expect(screen.getByRole('img', { name: 'Janela de 24 h fechada' })).toBeTruthy()
    cleanup()
    renderCard(card({ conversationId: null, ultimaMensagemEm: null, janelaExpiraEm: null }))
    expect(screen.queryByRole('img', { name: /Janela de 24 h/ })).toBeNull()
  })

  describe('campo Texto com site vira link (ZC-68)', () => {
    const SITE: FunnelCardFieldDto[] = [
      { chave: 'website', rotulo: 'Website', tipo: 'texto', colunaFonte: null },
      { chave: 'obs', rotulo: 'Observação', tipo: 'texto', colunaFonte: null },
      { chave: 'categoria', rotulo: 'Categoria', tipo: 'lista', colunaFonte: null },
      ...FIELDS,
    ]

    it('abre em nova guia com o valor gravado como rótulo; frase, lista e número continuam sem link', () => {
      renderCard(card({ camposFunil: { website: 'zaturno.com.br', obs: 'Prefere contato pela manhã', categoria: 'zaturno.com.br', frota: 12 } }), SITE)
      const links = within(screen.getByTestId('lead-card-fields')).getAllByRole('link')
      expect(links).toHaveLength(1)
      expect(links[0]!.getAttribute('href')).toBe('https://zaturno.com.br')
      expect(links[0]!.getAttribute('target')).toBe('_blank')
      expect(links[0]!.getAttribute('rel')).toContain('noopener')
      expect(links[0]!.getAttribute('draggable')).toBe('false')
      expect(links[0]!.firstChild!.textContent).toBe('zaturno.com.br')
      expect(screen.getByText('Prefere contato pela manhã').tagName).toBe('DD')
    })

    it('clicar, pressionar ou tocar no link não abre a ficha nem inicia o arraste do card', () => {
      const onOpen = vi.fn()
      const drag = { onMouseDown: vi.fn(), onPointerDown: vi.fn(), onTouchStart: vi.fn(), onKeyDown: vi.fn() }
      const actions = { members: [], canAssign: false, canSelect: false, canMarkLost: false, selected: false, onToggleSelect: vi.fn(), onAssign: vi.fn(), onOpen, onOpenChat: vi.fn(), onMarkLost: vi.fn() } satisfies LeadCardActions
      render(
        <LeadCardDisplayProvider fields={SITE} now={NOW}>
          <LeadCardView card={card({ camposFunil: { website: 'https://zaturno.com.br' } })} actions={actions} handleProps={drag} />
        </LeadCardDisplayProvider>,
      )
      const link = screen.getByRole('link', { name: /zaturno\.com\.br/ })
      fireEvent.mouseDown(link)
      fireEvent.pointerDown(link)
      fireEvent.touchStart(link)
      fireEvent.keyDown(link, { key: 'Enter' })
      fireEvent.click(link)
      expect(onOpen).not.toHaveBeenCalled()
      for (const handler of Object.values(drag)) expect(handler).not.toHaveBeenCalled()
      // No resto do card os mesmos eventos continuam abrindo e arrastando.
      const title = screen.getByText('Transportes Lima')
      fireEvent.mouseDown(title)
      fireEvent.pointerDown(title)
      fireEvent.touchStart(title)
      fireEvent.keyDown(title, { key: 'Enter' })
      fireEvent.click(title)
      expect(onOpen).toHaveBeenCalledTimes(2)
      for (const handler of Object.values(drag)) expect(handler).toHaveBeenCalledTimes(1)
    })
  })

  it('campanha encerrada fica na linha da campanha', () => {
    renderCard(card({ campanhaEncerrada: true }))
    expect(screen.getByText('Encerrada')).toBeTruthy()
  })
})
