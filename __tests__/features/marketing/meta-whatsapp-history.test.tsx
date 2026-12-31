/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ evidence: {} as Record<string, unknown>, save: vi.fn(), reprocess: vi.fn(), resolve: vi.fn(), denied: [] as string[] }))
vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: (key: string) => !mocks.denied.includes(key) }) }))
vi.mock('@/features/marketing/hooks/useMetaDeliveries', () => ({
  useConversionEvidence: () => mocks.evidence,
  useSaveEvidence: () => ({ isPending: false, mutateAsync: mocks.save }),
  useReprocessMeta: () => ({ isPending: false, mutateAsync: mocks.reprocess }),
  useResolveMeta: () => ({ isPending: false, mutateAsync: mocks.resolve }),
}))

import { ConversionDestinations } from '@/features/marketing/components/conversions/ConversionDestinations'

const destination = (extra: object = {}) => ({
  id: 'd1', canal: 'meta_whatsapp', proximaTentativaEm: null, chavePixel: null, conexaoId: 'c1', conexaoNome: 'Matriz', eventoMeta: 'Purchase', modo: 'transmissao', situacao: 'aguardando', motivo: null, transmitidaEm: null, tentativas: 0, podeReprocessar: false, conferencia: null, versaoAnterior: false,
  impedimentos: [{ codigo: 'sem_comprovacao', texto: 'Falta comprovar o canal.', orientacao: 'Informe em qual mensagem o cliente confirmou o resultado.' }], ...extra,
})
const show = (...destinos: object[]) => render(<ConversionDestinations leadId="l1" conversion={{ id: 'v1', acontecimento: 'venda', destinos } as never} />)
const button = (name: string) => screen.queryByRole('button', { name }) as HTMLButtonElement | null

beforeEach(() => {
  vi.clearAllMocks()
  mocks.denied = []
  mocks.evidence = { isError: false, data: { editavel: true, canais: ['whatsapp', 'telefone', 'outro'], atual: null, conversas: [], mensagens: [], interacoes: [] } }
})
afterEach(() => cleanup())

describe('destinos da conversão', () => {
  it('sem destino externo, nada aparece', () => {
    expect(show().container.textContent).toBe('')
  })

  it('aguardando: mostra o motivo, a orientação e a comprovação', () => {
    show(destination())
    expect(screen.getByText('Falta comprovar o canal.')).toBeTruthy()
    expect(screen.getByText(/Informe em qual mensagem/)).toBeTruthy()
    expect(button('Comprovar canal')).toBeTruthy()
    expect(button('Reprocessar')).toBeNull()
  })

  it('recebido não é anunciado como atribuído', () => {
    const { container } = show(destination({ situacao: 'aceito', impedimentos: [], transmitidaEm: '2026-12-31T13:42:00.000Z' }))
    expect(screen.getByText('Recebido pela plataforma')).toBeTruthy()
    expect(container.textContent).not.toMatch(/Atribuído/)
  })

  it('falha exige confirmação da tentativa antes de reprocessar', async () => {
    show(destination({ situacao: 'falha', impedimentos: [], motivo: 'A Meta recusou o evento.', podeReprocessar: true }))
    fireEvent.click(button('Reprocessar')!)
    expect(mocks.reprocess).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', {name:'Confirmar reprocessamento'}))
    await waitFor(()=>expect(mocks.reprocess).toHaveBeenCalledWith({id:'d1',tentativas:0,situacao:'falha'}))
  })

  it('liberar novo envio de um resultado incerto exige confirmar', async () => {
    show(destination({ situacao: 'incerto', impedimentos: [], conferencia: 't1' }))
    fireEvent.click(button('Não recebeu')!)
    expect(mocks.resolve).not.toHaveBeenCalled()
    const dialog = within(await screen.findByRole('alertdialog'))
    expect(dialog.getByText(/A Meta não descarta repetidos/)).toBeTruthy()
    fireEvent.click(dialog.getByRole('button', { name: 'Liberar novo envio' }))
    await waitFor(() => expect(mocks.resolve).toHaveBeenCalledWith({ deliveryId: 'd1', tentativa: 't1', recebido: false }))
  })

  it('envio incerto de uma versão anterior continua à mão para conferir', () => {
    show(destination({ situacao: 'substituido', impedimentos: [], conferencia: 't1', versaoAnterior: true }), destination({ id: 'd2', situacao: 'bloqueado' }))
    expect(screen.getByText(/versão anterior deste resultado/)).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'A Meta recebeu' })).toHaveLength(1)
  })

  it('quem só consulta não comprova nem confere', () => {
    mocks.denied = ['marketing.manage_sends']
    show(destination({ situacao: 'incerto', conferencia: 't1' }), destination({ id: 'd2', situacao: 'falha', podeReprocessar: true }))
    expect(['Comprovar canal', 'A Meta recebeu', 'Não recebeu', 'Reprocessar'].map(button)).toEqual([null, null, null, null])
  })
})

describe('comprovação', () => {
  const open = async () => {
    show(destination())
    fireEvent.click(button('Comprovar canal')!)
    return within(await screen.findByRole('dialog'))
  }

  it('outro canal encerra sem envio', async () => {
    const dialog = await open()
    const confirm = dialog.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
    fireEvent.click(dialog.getByRole('radio', { name: 'Outro canal' }))
    expect(dialog.getByText(/não é enviado à Meta Ads — WhatsApp/)).toBeTruthy()
    fireEvent.click(confirm)
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ canal: 'outro' }))
  })

  it('sem conversa oficial avisa; já enviado não muda', async () => {
    expect((await open()).getByText(/Nenhuma conversa em número oficial/)).toBeTruthy()
    cleanup()
    mocks.evidence = { isError: false, data: { editavel: false, canais: ['whatsapp', 'outro'], atual: null, conversas: [], mensagens: [], interacoes: [] } }
    const dialog = await open()
    expect(dialog.getByText(/A comprovação não pode mudar/)).toBeTruthy()
    expect((dialog.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
