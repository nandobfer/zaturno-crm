/** @vitest-environment happy-dom */

import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { framerMotionMock } from '../../helpers/framer-motion'
import { QUOTE_DOCUMENT } from '../../helpers/simulated-quote'

const mocks = vi.hoisted(() => ({ mutateAsync: vi.fn() }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/sales-agent/hooks/useSalesAgent', () => ({ useSimulateTurn: () => ({ mutateAsync: mocks.mutateAsync, isPending: false }) }))
vi.mock('@/features/clients/components/picker/ClientSearchPicker', () => ({ ClientSearchPicker: () => null }))

import { SimulatorTab } from '@/features/sales-agent/components/simulator/SimulatorTab'
import { DEFAULT_SALES_AGENT_CONFIG } from '@/features/sales-agent/schemas'
import { EMPTY_STATE } from '@/features/sales-agent/engine/types'
import { SIMULATED_QUOTE_FILE, SIMULATED_QUOTE_NOTICE } from '@/features/sales-agent/constants'

const response = (cotacao: unknown) => ({
  mensagens: ['Pronto! A cotação chega em seguida.'],
  estado: EMPTY_STATE,
  memorias: [],
  cotacao,
  passagem: null,
  painel: { segmento: 'novo', grupo: 'jogadas', perfilIndisponivel: false, qualificadas: [], considerados: [], jogadas: [], gatilho: null, erro: null, ferramentas: [], jev: null },
})
const cotacao = { itens: [], total: 24000, economia: 990, documento: QUOTE_DOCUMENT }

const send = async (texto: string) => {
  fireEvent.change(screen.getByLabelText('Mensagem do cliente'), { target: { value: texto } })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
  })
}

beforeEach(() => vi.clearAllMocks())

describe('Simulador — cotação na conversa', () => {
  it('o PDF da cotação aparece depois das mensagens do agente e abre a prévia; reiniciar limpa', async () => {
    mocks.mutateAsync.mockResolvedValue(response(cotacao))
    render(<SimulatorTab config={DEFAULT_SALES_AGENT_CONFIG} aiAvailable aiReason={null} retencaoDias={7} />)
    await send('pode mandar a cotação')
    const items = screen.getByRole('list', { name: 'Conversa simulada' }).querySelectorAll('li')
    expect(items).toHaveLength(3)
    expect(items[1]!.textContent).toContain('Pronto! A cotação chega em seguida.')
    expect(items[2]!.textContent).toContain(SIMULATED_QUOTE_FILE)
    expect(screen.queryByText(SIMULATED_QUOTE_NOTICE)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: `Abrir ${SIMULATED_QUOTE_FILE}` }))
    expect(screen.getByText(SIMULATED_QUOTE_NOTICE)).toBeTruthy()
    expect(screen.getByLabelText('Prévia da cotação').textContent).toContain('MET-350 · Meteor 350')

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Reiniciar' }))
    expect(screen.queryByRole('button', { name: `Abrir ${SIMULATED_QUOTE_FILE}` })).toBeNull()
  })

  it('a mensagem seguinte leva a cotação no histórico como documento enviado', async () => {
    mocks.mutateAsync.mockResolvedValueOnce(response(cotacao)).mockResolvedValueOnce(response(null))
    render(<SimulatorTab config={DEFAULT_SALES_AGENT_CONFIG} aiAvailable aiReason={null} retencaoDias={7} />)
    await send('pode mandar')
    await send('recebi, obrigado')
    const historico = mocks.mutateAsync.mock.calls[1]![0].historico as Array<{ autor: string; texto: string }>
    expect(historico.at(-1)).toEqual({ autor: 'agente', texto: `[Cotação enviada em PDF: ${SIMULATED_QUOTE_FILE}]` })
  })

  it('sem cotação: só os balões de texto', async () => {
    mocks.mutateAsync.mockResolvedValue(response(null))
    render(<SimulatorTab config={DEFAULT_SALES_AGENT_CONFIG} aiAvailable aiReason={null} retencaoDias={7} />)
    await send('oi')
    expect(screen.queryByRole('button', { name: `Abrir ${SIMULATED_QUOTE_FILE}` })).toBeNull()
    expect(screen.getByRole('list', { name: 'Conversa simulada' }).querySelectorAll('li')).toHaveLength(2)
  })
})

describe('Simulador — log do turno (ZC-70)', () => {
  it('R1: o aviso mostra o prazo configurado (singular e plural)', () => {
    const { unmount } = render(<SimulatorTab config={DEFAULT_SALES_AGENT_CONFIG} aiAvailable aiReason={null} retencaoDias={7} />)
    expect(screen.getByText(/Cada turno fica registrado por 7 dias para depuração/).textContent).toContain('Integrações › IA › Agente Atendente')
    expect(screen.getByText(/Nada é enviado nem gravado na conversa, lead, cotação ou memória/)).toBeTruthy()
    unmount()
    render(<SimulatorTab config={DEFAULT_SALES_AGENT_CONFIG} aiAvailable aiReason={null} retencaoDias={1} />)
    expect(screen.getByText(/registrado por 1 dia para/)).toBeTruthy()
  })

  it('envia sessaoId e turno; reiniciar começa outra sessão com o turno 1', async () => {
    mocks.mutateAsync.mockResolvedValue(response(null))
    render(<SimulatorTab config={DEFAULT_SALES_AGENT_CONFIG} aiAvailable aiReason={null} retencaoDias={7} />)
    await send('oi')
    await send('tem pneu?')
    const [first, second] = mocks.mutateAsync.mock.calls.map((call) => call[0] as { sessaoId: string; turno: number })
    expect(first!.sessaoId).toBeTruthy()
    expect(second).toMatchObject({ sessaoId: first!.sessaoId, turno: 2 })
    expect(first!.turno).toBe(1)
    fireEvent.click(screen.getByRole('button', { name: 'Reiniciar' }))
    await send('de novo')
    const third = mocks.mutateAsync.mock.calls[2]![0] as { sessaoId: string; turno: number }
    expect(third.turno).toBe(1)
    expect(third.sessaoId).not.toBe(first!.sessaoId)
  })
})

describe('Simulador — mensagem de botão ou lista (ZC-69, D5)', () => {
  it('a ação envia uma mensagem do tipo não suportado, que não vai ao histórico seguinte', async () => {
    mocks.mutateAsync.mockResolvedValue({ ...response(null), mensagens: [] })
    render(<SimulatorTab config={DEFAULT_SALES_AGENT_CONFIG} aiAvailable aiReason={null} retencaoDias={7} />)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Simular mensagem de botão ou lista' }))
    })
    expect(mocks.mutateAsync.mock.calls[0]![0]).toMatchObject({ tipo: 'nao_suportada', mensagem: '' })
    expect(screen.getByText('[Mensagem de botão ou lista]')).toBeTruthy()
    await send('oi')
    expect(mocks.mutateAsync.mock.calls[1]![0]).toMatchObject({ tipo: 'texto', mensagem: 'oi', historico: [] })
  })
})
