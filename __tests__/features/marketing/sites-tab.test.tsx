/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { MarketingSiteDto, MarketingSitesDto } from '@/features/marketing/sites/types'

const mocks = vi.hoisted(() => ({ query: {} as Record<string, unknown>, can: true, updateSite: vi.fn(), updateForm: vi.fn(), createButton: vi.fn(), updateButton: vi.fn(), issue: vi.fn(), refetch: vi.fn(), connections: {} as Record<string, unknown> }))
const mutation = (mutateAsync: unknown = vi.fn()) => ({ isPending: false, mutate: vi.fn(), mutateAsync })

vi.mock('framer-motion', async () => (await import('../../helpers/framer-motion')).framerMotionMock())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => mocks.can }) }))
vi.mock('@/features/marketing/hooks/useMarketingSites', () => ({
  PENDING_PAGE_SIZE: 10,
  useMarketingSites: () => mocks.query,
  useUpdateSite: () => mutation(mocks.updateSite),
  useUpdateForm: () => mutation(mocks.updateForm),
  useCreateSite: () => mutation(),
  useCreateForm: () => mutation(),
  useIssueCredential: () => mutation(mocks.issue),
  useRevokeCredential: () => mutation(),
  useTestForm: () => mutation(),
  useCreateButton: () => mutation(mocks.createButton),
  useUpdateButton: () => mutation(mocks.updateButton),
  useTestButton: () => mutation(),
  useSiteOptions: () => ({ data: { filiais: [], etapas: [], numeros: [{ id: '64b000000000000000000009', titulo: 'Vendas', canal: 'meta', telefone: '5545999887766', motivo: null }] } }),
  usePendingSubmissions: () => ({ data: undefined, isLoading: true }),
  usePendingSubmission: () => ({ data: undefined, isLoading: true }),
  useResolvePending: () => mutation(),
  useReprocessPending: () => mutation(),
}))

vi.mock('@/features/marketing/hooks/useMetaWeb', () => ({ useMetaWebConnections: () => mocks.connections }))

import { MarketingSitesTab } from '@/features/marketing/components/sites/MarketingSitesTab'
import { MarketingLinksTab } from '@/features/marketing/components/links/MarketingLinksTab'

const site: MarketingSiteDto = {
  id: 's1', nome: 'Site principal', publicId: 'site-publico', origens: ['https://www.acme.com.br'], ativo: true, situacao: 'atencao',
  problema: { categoria: 'campo_nao_encontrado', titulo: 'Campo mapeado não encontrado', orientacao: 'Confira o nome dos campos.', em: '2026-12-20T12:00:00.000Z' },
  ultimaComunicacaoEm: null, ultimaSubmissaoEm: null, pendencias: 2, credencial: null, versao: 4,
  botoes: [{ id: 'b1', nome: 'Orçamento', identificador: 'orcamento', seletor: '', whatsappNumberId: '64b000000000000000000009', numero: { titulo: 'Vendas', canal: 'meta', telefone: '5545999887766' }, mensagem: 'Olá', ativo: true, situacao: 'aguardando_conversa', motivo: null, detectadoEm: null, totais: { emitidas: 3, vinculadas: 0, ultimoVinculoEm: null }, versao: 2 }],
  formularios: [{ id: 'f1', nome: 'Contato', identificador: 'contato', seletor: '', confirmacao: 'evento', confirmacaoValor: '', mapeamento: { nome: '', celular: 'fone', telefone: '', email: '', cargo: '' }, filialId: null, filialNome: null, etapa: 'lead', etapaNome: 'Lead', ativo: true, problema: null, ultimaSubmissaoEm: null, pendencias: 2, versao: 1 }],
}
const data = (extra: Partial<MarketingSitesDto> = {}): MarketingSitesDto => ({ sites: [site], instalacao: { scriptUrl: 'https://crm.test/marketing/v1.js', apiUrl: 'https://crm.test/api' }, textos: { atribuicao: 1, compartilhamento: null }, origemIndisponivel: null, ativacaoIndisponivel: null, ...extra })
const loaded = (extra?: Partial<MarketingSitesDto>) => ({ isLoading: false, isError: false, data: data(extra), refetch: mocks.refetch })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can = true
  mocks.query = loaded()
})
afterEach(() => cleanup())

describe('Configurações › Marketing › Sites e formulários', () => {
  it('mostra a situação, o problema com a orientação e as pendências', () => {
    render(<MarketingSitesTab />)
    expect(screen.getByText('Requer atenção')).toBeTruthy()
    expect(screen.getByText('Campo mapeado não encontrado')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ver 2' })).toBeTruthy()
  })

  it('pausar pede confirmação e envia a versão lida', async () => {
    mocks.updateSite.mockResolvedValue(site)
    render(<MarketingSitesTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Pausar Site principal' }))
    expect(mocks.updateSite).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Pausar recebimento' }))
    await waitFor(() => expect(mocks.updateSite).toHaveBeenCalledWith({ id: 's1', versao: 4, ativo: false }))
  })

  it('a credencial aparece só depois de gerada e some ao fechar', async () => {
    mocks.issue.mockResolvedValue({ credencial: 'zms_segredo-novo' })
    render(<MarketingSitesTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Credencial' }))
    expect(document.body.textContent).not.toContain('zms_')
    fireEvent.click(screen.getByRole('button', { name: 'Gerar credencial' }))
    await waitFor(() => expect(document.body.innerHTML).toContain('zms_segredo-novo'))
    fireEvent.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Fechar' }).at(-1)!)
    await waitFor(() => expect(document.body.innerHTML).not.toContain('zms_segredo-novo'))
  })

  it('edição aberta enquanto a lista muda: salva com a versão que a pessoa leu, para o servidor acusar o conflito', async () => {
    mocks.updateSite.mockResolvedValue(site)
    const view = render(<MarketingSitesTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Editar Site principal' }))
    mocks.query = loaded({ sites: [{ ...site, origens: ['https://novo.acme.com.br'], versao: 5 }] })
    view.rerender(<MarketingSitesTab />)
    fireEvent.change(screen.getByLabelText(/Nome do site/), { target: { value: 'Outro nome' } })
    fireEvent.submit(document.getElementById('marketing-site-form')!)
    await waitFor(() => expect(mocks.updateSite).toHaveBeenCalledWith({ id: 's1', versao: 4, nome: 'Outro nome', origens: ['https://www.acme.com.br'] }))
  })

  it('o mesmo vale para o formulário', async () => {
    mocks.updateForm.mockResolvedValue(site)
    const view = render(<MarketingSitesTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Editar Contato' }))
    mocks.query = loaded({ sites: [{ ...site, formularios: [{ ...site.formularios[0]!, versao: 2 }] }] })
    view.rerender(<MarketingSitesTab />)
    fireEvent.change(screen.getByLabelText(/Nome do formulário/), { target: { value: 'Fale conosco' } })
    fireEvent.submit(document.getElementById('marketing-form-form')!)
    await waitFor(() => expect(mocks.updateForm).toHaveBeenCalledWith(expect.objectContaining({ id: 'f1', versao: 1, nome: 'Fale conosco' })))
  })

  describe('código do Pixel', () => {
    const connection = (extra: object = {}) => ({ modo: 'transmissao', pixel: { modo: 'existente', pixelId: '77777' }, sites: [{ id: 's1' }], mapeamentos: [{ eventoMeta: 'OrcamentoPedido', ativo: true, formulario: 'form:f1' }], ...extra })
    const open = (...connections: object[]) => {
      mocks.connections = { isLoading: false, isError: false, data: connections, refetch: vi.fn() }
      render(<MarketingSitesTab />)
      fireEvent.click(screen.getByRole('button', { name: 'Instalar' }))
      fireEvent.click(screen.getByText('Pixel'))
      return document.body.innerHTML
    }

    it('sai com o Pixel e o evento do vínculo que atende o formulário', () => {
      const html = open(connection({ modo: 'simulacao', mapeamentos: [{ eventoMeta: 'Lead', ativo: true, formulario: 'site:s1' }] }), connection())
      for (const text of ['trackSingleCustom', '77777', 'OrcamentoPedido', 'pixelLiberado']) expect(html).toContain(text)
    })

    it('sem vínculo do formulário, ou com dois diferentes, orienta em vez de dar um código errado', () => {
      expect(open(connection({ sites: [{ id: 'outro' }] }))).toContain('Antes, em Meta Ads')
      cleanup()
      const html = open(connection(), connection({ pixel: { modo: 'existente', pixelId: '88888' } }))
      expect(html).toContain('Mais de um vínculo')
      expect(html).not.toContain('trackSingle')
    })
  })

  it('botão de WhatsApp: mostra a situação e os totais, e pausar pede confirmação (ZC-97)', async () => {
    mocks.updateButton.mockResolvedValue(site)
    render(<MarketingSitesTab />)
    expect(screen.getByText('Aguardando confirmação')).toBeTruthy()
    expect(screen.getByText(/Referências emitidas: 3 · conversas confirmadas: 0/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Pausar Orçamento' }))
    expect(mocks.updateButton).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Pausar botão' }))
    await waitFor(() => expect(mocks.updateButton).toHaveBeenCalledWith({ siteId: 's1', id: 'b1', versao: 2, ativo: false }))
  })

  it('edição do botão mostra a prévia com a referência de exemplo e envia a versão lida', async () => {
    mocks.updateButton.mockResolvedValue(site)
    render(<MarketingSitesTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Editar Orçamento' }))
    const dialog = within(screen.getByRole('dialog'))
    fireEvent.change(dialog.getByLabelText(/Mensagem inicial/), { target: { value: 'Quero comprar' } })
    const preview = within(dialog.getByRole('region', { name: 'Prévia da mensagem' }))
    await waitFor(() => expect(preview.getByText(/Quero comprar\s+Ref: ZT-A7K2M9PX4Q/)).toBeTruthy())
    expect(preview.queryByRole('link')).toBeNull()
    fireEvent.submit(document.getElementById('marketing-button-form')!)
    await waitFor(() => expect(mocks.updateButton).toHaveBeenCalledWith(expect.objectContaining({ siteId: 's1', id: 'b1', versao: 2, mensagem: 'Quero comprar' })))
  })

  it('quem só consulta não vê ações de configuração', () => {
    mocks.can = false
    render(<MarketingSitesTab />)
    for (const name of ['Novo site', 'Credencial', 'Instalar', 'Pausar Site principal', 'Novo formulário', 'Novo botão', 'Pausar Orçamento']) expect(screen.queryByRole('button', { name }), name).toBeNull()
  })

  it('vazio orienta o cadastro; erro permite tentar de novo', () => {
    mocks.query = loaded({ sites: [] })
    const view = render(<MarketingSitesTab />)
    expect(screen.getByRole('button', { name: 'Cadastrar primeiro site' })).toBeTruthy()
    view.unmount()
    mocks.query = { isLoading: false, isError: true, data: undefined, error: new Error('x'), refetch: mocks.refetch }
    render(<MarketingSitesTab />)
    fireEvent.click(screen.getByRole('button', { name: /tentar/i }))
    expect(mocks.refetch).toHaveBeenCalled()
  })
})

describe('Configurações › Marketing › Gerador de links', () => {
  it('monta o link e, ao trocar de plataforma, mantém o que a pessoa escreveu', async () => {
    render(<MarketingLinksTab />)
    fireEvent.change(screen.getByLabelText(/Página de destino/), { target: { value: 'https://acme.com.br/?a=1#x' } })
    fireEvent.change(screen.getByLabelText(/Campanha \(nome\)/), { target: { value: 'Verão' } })
    await waitFor(() => expect(document.body.innerHTML).toContain('utm_campaign=Ver%C3%A3o'))
    expect(document.body.textContent).toContain('utm_id={campaignid}')
    fireEvent.click(screen.getByText('Meta Ads'))
    await waitFor(() => expect(document.body.textContent).toContain('utm_id={{campaign.id}}'))
    expect(document.body.textContent).toContain('utm_campaign=Ver%C3%A3o')
    expect(document.body.textContent).toContain('#x')
  })
})
