/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { QuoteDto } from '@/features/funnel/types'
import type { ProposalDto, ProposalTemplateDto } from '@/features/proposals/types'

const mocks = vi.hoisted(() => ({ emit: vi.fn(), send: vi.fn(), can: vi.fn(() => true) }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can }) }))
vi.mock('@/features/funnel/hooks/useQuotes', () => ({ useQuoteCredit: () => ({ data: undefined }) }))
vi.mock('@/features/funnel/components/quotes/QuoteRepriceDialog', () => ({ QuoteRepriceDialog: () => null }))
vi.mock('@/features/conversations/hooks/useSendTemplate', () => ({ useSendableTemplates: () => ({ data: { templates: [] }, isLoading: false }) }))

const TEMPLATE: ProposalTemplateDto = {
  id: 'e0000000000000000000000e', nome: 'Proposta padrão', categoryId: 'ca1', categoria: { nome: 'Propostas', titulo: 'Proposta', artigo: 'a', ordem: 0 }, filialId: null, filialNome: null, texto: 'Olá, {{contato.nome}}\n{{itens}}', imagemUrl: null, editavel: false, atualizadoEm: null, atualizadoPor: null,
}
vi.mock('@/features/proposals/hooks/useProposals', () => ({
  apiErrorDetails: () => null,
  OFFER_WINDOW_CODES: new Set(['OFFER_ENDED', 'VALIDITY_EXCEEDS_OFFER']),
  useLeadProposalTemplates: () => ({ data: [TEMPLATE], isLoading: false, isError: false }),
  useProposalPreviewContext: () => ({ data: { empresaNome: 'Órbita Pneus', filialNome: 'Centro', clienteNome: 'Auto Center', clienteNomeFantasia: null, clienteDocumento: '12.345.678/0001-90', clienteCidade: 'Maringá', clienteUf: 'PR', responsavelNome: null, vendedorNome: 'Ana', vendedorTelefone: '', vendedorEmail: '', contatoPrincipalNome: 'Marcos' } }),
  useProposalRevalidation: () => ({ data: undefined }),
  useProposalRecipients: () => ({ data: [{ contactId: 'c1', nome: 'Marcos', celular: '5544', principal: true, bloqueio: null, janelaExpiraEm: new Date(Date.now() + 3_600_000).toISOString() }], isLoading: false, isError: false }),
  useEmitProposal: () => ({ mutateAsync: mocks.emit, isPending: false }),
  useSendProposal: () => ({ mutateAsync: mocks.send, isPending: false }),
}))

import { ProposalWizard } from '@/features/proposals/components/wizard/ProposalWizard'
import { brDate } from '@/features/proposals/utils/proposal-text'

const QUOTE = 'b0000000000000000000000b'
const DAY = 24 * 60 * 60 * 1000
const quote: QuoteDto = {
  id: QUOTE, leadId: 'l1', codigo: 'COT-000045', status: 'aberta', total: 340, economia: 0, criadaEm: '2026-10-05T12:00:00Z', itensAlteradosEm: '2026-10-05T12:00:00Z', canceladaEm: null, propostas: 1,
  ofertaValidaAte: null, ofertasEncerradas: 0, envios: [], alteradaDepoisDoEnvio: false,
  itens: [{ id: 'i1', productId: null, offerId: null, ofertaNome: null, descricao: 'PNEU-1 · Pneu', unidade: 'un', quantidade: 4, precoTabela: null, pisoPreco: 85, precoUnitario: 85, subtotal: 340, ofertaFim: null, ofertaEncerrada: false }],
}
const previous = { id: 'p1', quoteId: QUOTE, numero: '000123', versao: 1, vencida: false, categoria: { nome: 'Propostas', titulo: 'Proposta', artigo: 'a' } } as ProposalDto

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockReturnValue(true)
  mocks.emit.mockResolvedValue({ id: 'p2', numero: '000123', versao: 2, categoria: { nome: 'Propostas', titulo: 'Proposta', artigo: 'a' } })
  mocks.send.mockResolvedValue({})
})
afterEach(() => cleanup())

const renderWizard = (proposals: ProposalDto[] = [], quotes: QuoteDto[] = [quote]) => render(<ProposalWizard open leadId="l1" quotes={quotes} proposals={proposals} initialQuoteId={QUOTE} onClose={vi.fn()} />)

const goToText = async () => {
  await waitFor(() => expect((screen.getByRole('button', { name: /Avançar/ }) as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(screen.getByRole('button', { name: /Avançar/ }))
}

describe('assistente "Nova proposta"', () => {
  it('avisa que a mesma cotação gera a versão seguinte (MSG-034)', () => {
    renderWizard([previous])
    expect(screen.getByText(/Esta cotação já tem a proposta nº 000123\. Esta será a versão 2/)).toBeTruthy()
    expect(screen.getByText(/COT-000045/)).toBeTruthy()
  })

  it('validade e condições de pagamento são obrigatórias na geração (D1)', async () => {
    renderWizard()
    await goToText()
    const avancar = () => screen.getByRole('button', { name: /Avançar/ }) as HTMLButtonElement
    expect(avancar().disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Validade (dias)'), { target: { value: '10' } })
    expect(avancar().disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Condições de pagamento'), { target: { value: 'PIX' } })
    await waitFor(() => expect(avancar().disabled).toBe(false))
  })

  it('validade além do fim da oferta: bloqueia com o máximo e "Ajustar" preenche o prazo (D3)', async () => {
    const withOffer = { ...quote, ofertaValidaAte: new Date(Date.now() + 5 * DAY + 3_600_000).toISOString() }
    renderWizard([], [withOffer])
    await goToText()
    fireEvent.change(screen.getByLabelText('Condições de pagamento'), { target: { value: 'PIX' } })
    fireEvent.change(screen.getByLabelText('Validade (dias)'), { target: { value: '10' } })
    expect(await screen.findByText('A validade máxima é de 5 dias, pelo fim das ofertas.')).toBeTruthy()
    expect(screen.getByTestId('offer-window-alert').textContent).toContain('Reduza o prazo, atualize o preço ou remova o produto')
    expect((screen.getByRole('button', { name: /Avançar/ }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /Ajustar para 5 dias/ }))
    await waitFor(() => expect((screen.getByLabelText('Validade (dias)') as HTMLInputElement).value).toBe('5'))
    await waitFor(() => expect((screen.getByRole('button', { name: /Avançar/ }) as HTMLButtonElement).disabled).toBe(false))
  })

  it('oferta encerrada na cotação bloqueia a primeira etapa (D3)', async () => {
    const ended = { ...quote, ofertasEncerradas: 1, itens: [{ ...quote.itens[0]!, ofertaNome: 'Queima', ofertaEncerrada: true }] }
    renderWizard([], [ended])
    expect(screen.getByText(/oferta encerrada/)).toBeTruthy()
    expect((screen.getByRole('button', { name: /Avançar/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('"Só gerar o PDF" gera sem enviar, com a validade e o pagamento informados', async () => {
    renderWizard()
    await goToText()
    fireEvent.change(screen.getByLabelText('Validade (dias)'), { target: { value: '15' } })
    fireEvent.change(screen.getByLabelText('Condições de pagamento'), { target: { value: 'PIX' } })
    await waitFor(() => expect((screen.getByRole('button', { name: /Avançar/ }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: /Avançar/ }))
    fireEvent.click(await screen.findByRole('button', { name: /Só gerar o PDF/ }))
    await waitFor(() => expect(mocks.emit).toHaveBeenCalledTimes(1))
    expect(mocks.emit.mock.calls[0]![0]).toMatchObject({ quoteId: QUOTE, templateId: TEMPLATE.id, validadeDias: 15, pagamento: 'PIX' })
    expect(mocks.send).not.toHaveBeenCalled()
  })

  const fillAndGoToSend = async (dias: string) => {
    fireEvent.change(screen.getByLabelText('Validade (dias)'), { target: { value: dias } })
    fireEvent.change(screen.getByLabelText('Condições de pagamento'), { target: { value: 'PIX' } })
    await waitFor(() => expect((screen.getByRole('button', { name: /Avançar/ }) as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: /Avançar/ }))
    return (await screen.findByLabelText('Mensagem junto do PDF')) as HTMLTextAreaElement
  }

  it('mensagem padrão acompanha a validade digitada e sai com o número e a validade gravados (#126)', async () => {
    mocks.emit.mockResolvedValue({ id: 'p2', numero: '000001', versao: 1, validaAte: '2026-10-25T20:10:00Z', categoria: { nome: 'Propostas', titulo: 'Proposta', artigo: 'a' } })
    renderWizard()
    await goToText()
    const legenda = await fillAndGoToSend('5')
    expect(legenda.value).toBe(`Olá, Marcos! Segue a proposta, válida até ${brDate(new Date(Date.now() + 5 * DAY))}.`)
    fireEvent.click(screen.getByRole('button', { name: /Gerar e enviar/ }))
    await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(1))
    expect(mocks.send.mock.calls[0]![0].input.legenda).toBe('Olá, Marcos! Segue a proposta nº 000001, válida até 25/10/2026.')
  })

  it('mensagem editada à mão não muda com a validade e é enviada como está (#126)', async () => {
    renderWizard()
    await goToText()
    fireEvent.change(await fillAndGoToSend('5'), { target: { value: 'Segue a proposta combinada.' } })
    fireEvent.click(screen.getByRole('button', { name: /Voltar/ }))
    const legenda = await fillAndGoToSend('10')
    expect(legenda.value).toBe('Segue a proposta combinada.')
    fireEvent.click(screen.getByRole('button', { name: /Gerar e enviar/ }))
    await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(1))
    expect(mocks.send.mock.calls[0]![0].input.legenda).toBe('Segue a proposta combinada.')
  })
})
