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
  useReprocessMeta: () => ({ isPending: false, mutate: mocks.reprocess }),
  useResolveMeta: () => ({ isPending: false, mutateAsync: mocks.resolve }),
}))

import { ConversionDestinations } from '@/features/marketing/components/conversions/ConversionDestinations'

const destination = (extra: object = {}) => ({
  id: 'd1', canal: 'meta_web', proximaTentativaEm: null, chavePixel: null, conexaoId: 'c1', conexaoNome: 'Site', eventoMeta: 'Schedule', modo: 'transmissao', situacao: 'aguardando', motivo: null, transmitidaEm: null, tentativas: 0, podeReprocessar: false, conferencia: null, versaoAnterior: false,
  impedimentos: [{ codigo: 'sem_comprovacao', texto: 'Falta comprovar o canal.', orientacao: 'Informe em qual mensagem o cliente confirmou o resultado.' }], ...extra,
})
const show = (acontecimento: string, ...destinos: object[]) => render(<ConversionDestinations leadId="l1" conversion={{ id: 'v1', acontecimento, destinos } as never} />)
const button = (name: string) => screen.queryByRole('button', { name }) as HTMLButtonElement | null

beforeEach(() => {
  vi.clearAllMocks()
  mocks.denied = []
  mocks.evidence = { isError: false, data: { editavel: true, canais: ['telefone', 'loja', 'email', 'automatico', 'outro'], atual: null, conversas: [], mensagens: [], interacoes: [] } }
})
afterEach(() => cleanup())

/** Meta Ads na ficha do lead (ZC-99): mesmo quadro da Meta Ads — WhatsApp, com o canal informado pela pessoa. */
describe('Meta Ads na ficha', () => {
  it('identifica o conector, o evento e a próxima tentativa', () => {
    const { container } = show('compromisso', destination({ situacao: 'pendente', impedimentos: [], proximaTentativaEm: '2026-12-31T13:42:00.000Z' }))
    expect(container.textContent).toContain('Meta Ads · Schedule')
    expect(screen.getByText(/Próxima tentativa/)).toBeTruthy()
  })

  it('o identificador do Pixel não é anunciado como deduplicação', () => {
    show('submissao_site', destination({ situacao: 'aceito', impedimentos: [], chavePixel: 'presente' }))
    expect(screen.getByText(/Só a Meta confirma/)).toBeTruthy()
  })

  it('o envio de formulário não pede canal: o próprio envio comprova', () => {
    show('submissao_site', destination({ situacao: 'bloqueado' }))
    expect([button('Informar canal'), button('Comprovar canal')]).toEqual([null, null])
  })

  it('num evento sem WhatsApp, nenhum canal vem marcado e a escolha basta', async () => {
    show('compromisso', destination())
    fireEvent.click(button('Informar canal')!)
    const dialog = within(await screen.findByRole('dialog'))
    const confirm = dialog.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement
    expect(dialog.queryByRole('radio', { name: 'WhatsApp' })).toBeNull()
    expect(confirm.disabled).toBe(true)
    fireEvent.click(dialog.getByRole('radio', { name: 'Loja física' }))
    fireEvent.click(confirm)
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ canal: 'loja' }))
  })
})
