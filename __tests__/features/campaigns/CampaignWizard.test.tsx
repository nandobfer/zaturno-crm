/** @vitest-environment jsdom */

import React from 'react'
import Link from 'next/link'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { framerMotionMock } from '../../helpers/framer-motion'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), replace: vi.fn(), push: vi.fn(), can: vi.fn<(permission: string) => boolean>(() => true) }))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('next/navigation', () => ({
  useParams: () => ({ slug: 'acme' }),
  useRouter: () => ({ replace: mocks.replace, push: mocks.push }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/api', () => ({
  api: { get: mocks.get, post: mocks.post, patch: mocks.patch },
  apiErrorMessage: (error: { message?: string }, fallback: string) => error?.message ?? fallback,
}))
vi.mock('@/features/users/hooks/usePermissions', () => ({
  usePermissions: () => ({ userId: 'u1', isLoading: false, can: mocks.can, canAny: () => true, canAll: () => true }),
}))
vi.mock('@/features/users/hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ data: { _id: 'u1', nome: 'Ana', empresas: [{ slug: 'acme', nome: 'Acme Pneus' }] } }),
}))
vi.mock('@/lib/pusher/useCompanyRealtime', () => ({ useCompanyRealtime: vi.fn() }))

import { CampaignWizard } from '@/features/campaigns/components/wizard/CampaignWizard'
import { NavigationGuardProvider } from '@/features/layout/components/NavigationGuardProvider'
import { DEFAULT_CAMPAIGN } from '@/features/campaigns/schemas'
import type { CampaignDetailDto } from '@/features/campaigns/types'

const ok = (data: unknown) => Promise.resolve({ data: { success: true, data } })

const template = (over: Record<string, unknown> = {}) => ({
  templateId: 'tpl-1', wabaId: 'w1', isGlobalWaba: false, name: 'oferta_safra', language: 'pt_BR', category: 'MARKETING', status: 'APPROVED',
  rejectedReason: null, qualityScore: 'GREEN', header: null, body: { text: 'Olá {{1}}, confira a oferta {{2}}.', examples: { '1': 'João', '2': 'Pneus' } },
  footer: null, buttons: [], updatedAt: '2026-09-01T00:00:00Z', ownedByCompany: false, canEdit: false, canDelete: false, lockReason: 'external', ...over,
})
const templates = (list = [template(), template({ templateId: 'tpl-2', name: 'boas_vindas', body: { text: 'Bem-vindo!' } })]) =>
  ({ registrationId: 'reg-1', isGlobalWaba: false, numero: 'Acme Vendas', templates: list, lastSyncedAt: null, syncError: null })

/** Números ativos da empresa (ZC-37): com um só, ele vem escolhido na campanha nova. */
const NUMBER = { id: 'abababababababababababab', wabaId: 'w1', titulo: 'Acme Vendas', verifiedName: 'Acme', displayPhoneNumber: '+55 41 4000-0000', ativo: true, situacao: 'conectada' }
function routeGet(url: string) {
  if (url.endsWith('/whatsapp-numbers')) return ok({ numbers: [NUMBER] })
  if (url.endsWith('/offers')) return ok({ items: [], total: 0, tipos: [], ultimaCarga: null })
  if (url.endsWith('/campaigns/whatsapp-templates')) return ok(templates())
  if (url.endsWith('/campaigns/channel-limit')) return ok({ registrationId: 'reg-1', numero: 'Acme Vendas', tier: 'TIER_1K', limite: 1000 })
  if (url.endsWith('/campaigns/city-suggestions')) return ok([{ cidade: 'Uberlândia', uf: 'MG', clientes: 3 }])
  return ok([])
}

const scheduled = (): CampaignDetailDto => ({
  id: 'c1', codigo: 'CMP-0001', nome: 'Safra', objetivo: '', status: 'agendada', oferta: null,
  ofertaModo: 'oferta', produtosAvulsos: 0, periodo: { inicio: null, fim: null }, criadaPor: { id: 'u2', nome: 'Bruno' }, aprovacaoResumo: null,
  publicoEstimado: { contatos: 10, clientes: 8 }, agendaInicio: null, terminoPrevisto: null,
  disparo: {
    iniciadoEm: null, concluidoEm: null, leads: 0,
  },
  submetidaPor: null, criadaEm: '2026-09-01T00:00:00Z', input: { ...DEFAULT_CAMPAIGN, nome: 'Safra', whatsappNumberId: 'abababababababababababab' },
  exclusoes: { foraFiliais: 0, foraLista: 0, foraFiltros: 0, semWhatsapp: 1, optOut: 1 }, plano: null, templateEnviado: 'oferta_safra', textoEnviado: 'Olá [Razão social]',
  aprovacao: [], historico: [], regras: '', statusGravado: 'agendada', podeEditar: true, motivoBloqueioEdicao: null,
})

const stepStatus = (name: string) => screen.getByRole('button', { name }).getAttribute('data-status')

function renderWizard(campaign: CampaignDetailDto | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <CampaignWizard campaign={campaign} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockImplementation(() => true)
  mocks.get.mockImplementation(routeGet)
  mocks.post.mockImplementation(() => ok({ clientes: 3, contatos: 5, exclusoes: { foraFiliais: 1, foraFiltros: 0, semWhatsapp: 0, optOut: 0 } }))
})
afterEach(() => cleanup())

// jsdom + o assistente inteiro (grupos, públicos prontos e painel do #197): sob a suíte paralela passa de 5 s.
describe('CampaignWizard', { timeout: 15_000 }, () => {
  it('Próximo avança sem validar e navega pelas 5 etapas até Confirmar; submeter exige etapas completas', async () => {
    renderWizard(null)
    expect(screen.getByText(/Etapa 1 de 5/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Próximo/ }))
    await waitFor(() => expect(screen.getByText(/Etapa 2 de 5/)).toBeTruthy())
    expect(screen.queryByText('Informe ao menos 3 caracteres')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Próximo/ }))
    await waitFor(() => expect(screen.getByText(/Etapa 3 de 5/)).toBeTruthy())
    expect(await screen.findByRole('button', { name: 'oferta_safra' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Próximo/ }))
    await waitFor(() => expect(screen.getByText(/Etapa 4 de 5/)).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: /Próximo/ }))
    await waitFor(() => expect(screen.getByText(/Etapa 5 de 5/)).toBeTruthy())

    const submit = screen.getByRole('button', { name: /Submeter para aprovação/ }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    expect(screen.getByText(/Escolha uma oferta ativa, produtos avulsos ou siga sem oferta/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Defina o período da campanha \(data início e data fim\)/ })).toBeTruthy()
    expect(screen.queryByText(/Complete as etapas marcadas no topo/)).toBeNull()

    // Salvar inválido leva à primeira etapa com erro.
    fireEvent.click(screen.getByRole('button', { name: /Salvar rascunho/ }))
    await waitFor(() => expect(screen.getByText(/Etapa 1 de 5/)).toBeTruthy())
    expect(await screen.findByText('Informe ao menos 3 caracteres')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Etapa 4: Agenda' }))
    await waitFor(() => expect(screen.getByText(/Etapa 4 de 5/)).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: /Etapa anterior/ }))
    await waitFor(() => expect(screen.getByText(/Etapa 3 de 5/)).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: 'Etapa 1: Segmento' }))
    await waitFor(() => expect(screen.getByText(/Etapa 1 de 5/)).toBeTruthy())
  })

  it('sem o limite de 24 h do número na Meta a submissão fica travada e a pendência leva à Agenda', async () => {
    mocks.get.mockImplementation((url: string) => (url.endsWith('/campaigns/channel-limit') ? Promise.reject(new Error('meta')) : routeGet(url)))
    renderWizard(null)
    // ZC-37: o limite é o do número de envio, escolhido (o único ativo) ao abrir a etapa WhatsApp.
    fireEvent.click(screen.getByRole('button', { name: 'Etapa 3: WhatsApp' }))
    await screen.findByRole('button', { name: 'oferta_safra' })
    fireEvent.click(screen.getByRole('button', { name: 'Etapa 5: Confirmar' }))
    const pending = await screen.findByRole('button', { name: /Não foi possível obter o limite de 24 h/ })
    expect((screen.getByRole('button', { name: /Submeter para aprovação/ }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(pending)
    await waitFor(() => expect(screen.getByText(/Etapa 4 de 5/)).toBeTruthy())
  })

  it('campanha nova: todas as etapas liberadas, etapas neutras até serem deixadas e rodapé fora do card, sem sticky', async () => {
    renderWizard(null)
    expect(screen.getByRole('heading', { level: 1, name: 'Nova campanha' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Campanhas' }).getAttribute('href')).toBe('/acme/campanhas')

    expect(screen.getByRole('button', { name: 'Etapa 1: Segmento' }).getAttribute('aria-current')).toBe('step')
    // Primeira visita: a etapa atual fica neutra (número) até a pessoa sair dela; não visitadas também.
    expect(stepStatus('Etapa 1: Segmento')).toBe('todo')
    expect(stepStatus('Etapa 2: Oferta')).toBe('todo')
    expect(screen.getByRole('button', { name: 'Etapa 2: Oferta' }).textContent).toBe('2')
    expect(screen.queryByText('Informe ao menos 3 caracteres')).toBeNull()
    expect(screen.queryByRole('button', { name: /Etapa anterior/ })).toBeNull()

    const footer = screen.getByRole('button', { name: /Próximo/ }).parentElement!
    expect(footer.className).not.toMatch(/sticky/)
    expect(screen.getByRole('region', { name: 'Segmentação da base de clientes' }).contains(footer)).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Etapa 3: WhatsApp' }))
    await waitFor(() => expect(screen.getByText(/Etapa 3 de 5/)).toBeTruthy())
  })

  it('público estimado vem da prévia do servidor (debounce) com a régua de exclusão', async () => {
    renderWizard(null)
    await waitFor(() => expect(mocks.post).toHaveBeenCalledWith('/acme/campaigns/audience-preview', expect.objectContaining({ filiais: 'todas' })), { timeout: 2000 })
    // A régua fica recolhida (#197): abre ao clicar.
    fireEvent.click(await screen.findByRole('button', { name: 'Régua de exclusão' }))
    expect(await screen.findByText(/Fora das filiais escolhidas/)).toBeTruthy()
  })

  it('segmento: UF por autocomplete e cidade da base por Enter entram na prévia; filiais vazias avisam; régua em funil', async () => {
    renderWizard(null)
    // Localização e Funil ficam em grupos fechados (#197): abrir antes de usar.
    fireEvent.click(screen.getByRole('button', { name: /Localização/ }))
    fireEvent.click(screen.getByRole('button', { name: /Funil e interesse/ }))
    const uf = screen.getByRole('combobox', { name: 'UF' })
    fireEvent.change(uf, { target: { value: 'minas' } })
    fireEvent.keyDown(uf, { key: 'Enter' })
    expect(screen.getByRole('button', { name: 'Remover MG — Minas Gerais' })).toBeTruthy()

    const city = screen.getByRole('combobox', { name: 'Cidades' })
    // Só cidades da base: texto que não está nas sugestões não vira chip.
    fireEvent.change(city, { target: { value: 'Uberlandya' } })
    expect(screen.queryByRole('button', { name: /Adicionar/ })).toBeNull()
    fireEvent.change(city, { target: { value: 'Uberlândia' } })
    await screen.findByText('3 clientes')
    fireEvent.keyDown(city, { key: 'Enter' })

    await waitFor(
      () => expect(mocks.post).toHaveBeenCalledWith('/acme/campaigns/audience-preview', expect.objectContaining({ filtros: expect.objectContaining({ ufs: ['MG'], cidades: ['Uberlândia'] }) })),
      { timeout: 2000 },
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Régua de exclusão' }))
    expect(await screen.findByText('Base de clientes')).toBeTruthy()
    expect(screen.getByText('= Público')).toBeTruthy()

    // Interesse mínimo por foguinhos: 3 vira filtro; voltar a 0 remove o filtro.
    expect(screen.getByText('Qualquer interesse')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Definir interesse 3' }))
    expect(screen.getByText('A partir de 3 — informou necessidade')).toBeTruthy()
    await waitFor(() => expect(mocks.post).toHaveBeenLastCalledWith('/acme/campaigns/audience-preview', expect.objectContaining({ filtros: expect.objectContaining({ interesseMin: 3 }) })), { timeout: 2000 })
    fireEvent.click(screen.getByRole('button', { name: 'Definir interesse 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Definir interesse 1' }))
    await waitFor(() => expect(mocks.post).toHaveBeenLastCalledWith('/acme/campaigns/audience-preview', expect.objectContaining({ filtros: expect.objectContaining({ interesseMin: null }) })), { timeout: 2000 })

    fireEvent.click(screen.getByRole('radio', { name: 'Escolher filiais' }))
    expect(await screen.findByText(/Nenhuma filial escolhida|Nenhuma filial disponível/)).toBeTruthy()
  })

  it('WhatsApp: sem linha do número nem sincronização; escolher esconde os outros e clicar de novo desfaz', async () => {
    renderWizard(null)
    fireEvent.click(screen.getByRole('button', { name: 'Etapa 3: WhatsApp' }))
    const row = await screen.findByRole('button', { name: 'oferta_safra' })
    expect(screen.queryByText(/Envio pelo número/)).toBeNull()
    expect(stepStatus('Etapa 1: Segmento')).toBe('pending')
    expect(stepStatus('Etapa 3: WhatsApp')).toBe('todo')
    expect(screen.queryByText('Escolha o template da mensagem.')).toBeNull()
    expect(screen.queryByRole('button', { name: /Sincronizar/ })).toBeNull()
    expect(screen.queryByText(/Sincronizado com a Meta|pré-aprovadas pela Meta/)).toBeNull()
    expect(screen.queryByRole('button', { name: /Novo template/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Editar template|Excluir template|Visualizar template/ })).toBeNull()

    fireEvent.click(row)
    await waitFor(() => expect(row.getAttribute('aria-pressed')).toBe('true'))
    expect(screen.queryByRole('button', { name: 'boas_vindas' })).toBeNull()
    expect(screen.queryByRole('textbox', { name: /Buscar/ })).toBeNull()
    expect(screen.queryByText('Clique no template para trocar.')).toBeNull()
    expect(screen.getAllByTestId('template-variable')).toHaveLength(2)
    expect(screen.getAllByTestId('variable-example').map((el) => el.textContent)).toEqual(['João', 'Pneus'])
    expect(screen.queryByText('Mensagem')).toBeNull() // um grupo só: sem título
    expect(screen.getByTestId('template-preview-body').textContent).toContain('Olá {{1}}')
    expect(stepStatus('Etapa 3: WhatsApp')).toBe('todo')

    // Origem por cliques: origem → campos daquela origem → fecha; reabrir começa nela; voltar.
    const picker = screen.getByRole('button', { name: /^Origem de Mensagem \{\{1\}\}/ })
    fireEvent.click(picker)
    expect(picker.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Contato' }))
    expect(screen.queryByRole('button', { name: 'Cliente' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Primeiro nome do contato' }))
    await waitFor(() => expect(picker.getAttribute('aria-expanded')).toBe('false'))
    expect(picker.textContent).toContain('Contato · Primeiro nome do contato')
    expect(screen.getByTestId('template-preview-body').textContent).toContain('Olá [Primeiro nome do contato]')
    expect(screen.getByLabelText('Se o dado estiver vazio, usar')).toBeTruthy()
    fireEvent.click(picker)
    expect(screen.getByRole('button', { name: 'Primeiro nome do contato' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Voltar para origens' }))
    expect(await screen.findByRole('button', { name: 'Cliente' })).toBeTruthy()
    // Abrir outra variável fecha esta.
    fireEvent.click(screen.getByRole('button', { name: /^Origem de Mensagem \{\{2\}\}/ }))
    await waitFor(() => expect(picker.getAttribute('aria-expanded')).toBe('false'))

    // Clicar de novo no escolhido desfaz: a lista e a pendência voltam e o mapeamento é descartado.
    fireEvent.click(row)
    expect(await screen.findByRole('button', { name: 'boas_vindas' })).toBeTruthy()
    expect(screen.queryAllByTestId('template-variable')).toHaveLength(0)
    expect(stepStatus('Etapa 3: WhatsApp')).toBe('todo')
    fireEvent.click(screen.getByRole('button', { name: 'oferta_safra' }))
    expect((await screen.findByRole('button', { name: /^Origem de Mensagem \{\{1\}\}/ })).textContent).toContain('Escolher origem')
  })

  it('WhatsApp: mapeamento completo tira a pendência e a prévia usa um cliente do público; template sumido avisa', async () => {
    mocks.post.mockImplementation(() =>
      ok({
        clientes: 1, contatos: 1, exclusoes: { foraFiliais: 0, foraFiltros: 0, semWhatsapp: 0, optOut: 0 },
        amostra: { cliente: { razaoSocial: 'Fazenda Sol', nomeFantasia: null, cidade: 'Rio Verde', uf: 'GO' }, contato: { nome: 'Maria Souza' }, responsavel: { vendedor: null, filial: null } },
      }),
    )
    const mapped = {
      ...scheduled(),
      status: 'rascunho' as const,
      // Rascunho não está publicado: o painel de disparo (com a própria prévia) não aparece.
      disparo: scheduled().disparo,
      input: {
        ...DEFAULT_CAMPAIGN,
        nome: 'Safra',
        whatsappNumberId: 'abababababababababababab',
        template: {
          templateId: 'tpl-1', nome: 'oferta_safra', idioma: 'pt_BR', categoria: 'MARKETING' as const, midiaCabecalho: null,
          variaveis: { 'body.1': { tipo: 'contato' as const, campo: 'primeiroNome', seVazio: 'cliente' }, 'body.2': { tipo: 'campanha' as const, campo: 'nome' } },
        },
      },
    }
    const { unmount } = renderWizard(mapped)
    fireEvent.click(screen.getByRole('button', { name: 'Etapa 3: WhatsApp' }))
    expect(await screen.findByTestId('template-preview-body')).toBeTruthy()
    expect(screen.getByTestId('template-preview-body').textContent).toContain('Olá [Primeiro nome do contato], confira a oferta Safra.')
    expect(stepStatus('Etapa 3: WhatsApp')).toBe('done')
    await waitFor(() => expect((screen.getByRole('radio', { name: 'Com um cliente do público' }) as HTMLButtonElement).disabled).toBe(false), { timeout: 2000 })
    fireEvent.click(screen.getByRole('radio', { name: 'Com um cliente do público' }))
    expect(screen.getByTestId('template-preview-body').textContent).toContain('Olá Maria, confira a oferta Safra.')
    unmount()

    mocks.get.mockImplementation((url: string) => (url.endsWith('/campaigns/whatsapp-templates') ? ok(templates([template({ templateId: 'outro' })])) : routeGet(url)))
    renderWizard(mapped)
    fireEvent.click(screen.getByRole('button', { name: 'Etapa 3: WhatsApp' }))
    expect(await screen.findByText(/não está mais aprovado no número de envio/)).toBeTruthy()
    await waitFor(() => expect(stepStatus('Etapa 3: WhatsApp')).toBe('pending'))
  })

  it('Próximo com pendências: etapa deixada fica com alerta sem ✓, campo marcado ao voltar, ✓ ao completar, volta ao topo e uma linha por item', async () => {
    const original = Element.prototype.getBoundingClientRect
    const originalScroll = Element.prototype.scrollIntoView
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    // O stepper já saiu da tela (página rolada até o rodapé).
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this.classList.contains('scroll-mt-4') ? ({ top: -400 } as DOMRect) : original.call(this)
    })
    try {
      renderWizard(null)
      for (const n of [2, 3, 4, 5]) {
        fireEvent.click(screen.getByRole('button', { name: /Próximo/ }))
        await waitFor(() => expect(screen.getByText(new RegExp(`Etapa ${n} de 5`))).toBeTruthy())
      }
      expect(scroll).toHaveBeenCalledTimes(4)
      expect(scroll).toHaveBeenLastCalledWith(expect.objectContaining({ block: 'start' }))

      for (const name of ['Etapa 1: Segmento', 'Etapa 2: Oferta', 'Etapa 3: WhatsApp', 'Etapa 4: Agenda']) expect(stepStatus(name)).toBe('pending')
      expect(stepStatus('Etapa 5: Confirmar')).toBe('todo')
      expect(screen.getByRole('button', { name: 'Etapa 5: Confirmar' }).textContent).toBe('5')
      expect(document.getElementById('segmento-pendencias')?.textContent).toBe('1 pendência')

      expect(screen.getByRole('button', { name: 'Informe o nome da campanha (etapa Segmento)' })).toBeTruthy()
      expect(screen.queryByText(/Complete as etapas marcadas no topo/)).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Escolha o template (etapa WhatsApp)' }))
      await waitFor(() => expect(screen.getByText(/Etapa 3 de 5/)).toBeTruthy())
      expect(screen.getByText('Escolha o template da mensagem.')).toBeTruthy()

      fireEvent.click(screen.getByRole('button', { name: 'Etapa 1: Segmento' }))
      expect(await screen.findByText('Informe ao menos 3 caracteres')).toBeTruthy()
      const nome = screen.getByLabelText(/^Nome da campanha/)
      expect(nome.getAttribute('aria-invalid')).toBe('true')
      fireEvent.change(nome, { target: { value: 'Safra 2026' } })
      await waitFor(() => expect(stepStatus('Etapa 1: Segmento')).toBe('done'))
      expect(screen.queryByText('Informe ao menos 3 caracteres')).toBeNull()
    } finally {
      rect.mockRestore()
      Element.prototype.scrollIntoView = originalScroll
    }
  })

  it('ZC-37: número de envio na etapa WhatsApp; trocar para outra WABA limpa o template com aviso, na mesma WABA mantém', async () => {
    const OTHER = { ...NUMBER, id: 'cdcdcdcdcdcdcdcdcdcdcdcd', titulo: 'Pós-venda', wabaId: 'w2' }
    const SAME = { ...NUMBER, id: 'efefefefefefefefefefefef', titulo: 'Comercial', wabaId: 'w1' }
    mocks.get.mockImplementation((url: string) => (url.endsWith('/whatsapp-numbers') ? ok({ numbers: [NUMBER, SAME, OTHER] }) : routeGet(url)))
    const draft: CampaignDetailDto = {
      ...scheduled(),
      status: 'rascunho',
      statusGravado: 'rascunho',
      disparo: scheduled().disparo,
      input: { ...DEFAULT_CAMPAIGN, nome: 'Safra', whatsappNumberId: NUMBER.id, template: { templateId: 'tpl-2', nome: 'boas_vindas', idioma: 'pt_BR', categoria: 'MARKETING', variaveis: {}, midiaCabecalho: null } },
    }
    renderWizard(draft)
    fireEvent.click(screen.getByRole('button', { name: 'Etapa 3: WhatsApp' }))
    const picker = await screen.findByRole('radiogroup', { name: 'Número de envio' })
    expect(picker).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: /^Comercial/ }))
    expect(screen.queryByText(/é de outra conta do WhatsApp/)).toBeNull()
    expect(await screen.findByRole('button', { name: 'boas_vindas' })).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: /^Pós-venda/ }))
    expect(await screen.findByText(/O template “boas_vindas” é de outra conta do WhatsApp/)).toBeTruthy()
    // As templates da WABA do novo número são pedidas com o número na consulta.
    await waitFor(() => expect(mocks.get.mock.calls.some(([url, config]) => String(url).endsWith('/campaigns/whatsapp-templates') && JSON.stringify(config ?? {}).includes(OTHER.id))).toBe(true))
  })

  it('campanha salva completa: etapas concluídas desde a abertura e "Tudo pronto para submeter"', async () => {
    const complete: CampaignDetailDto = {
      ...scheduled(),
      status: 'rascunho',
      statusGravado: 'rascunho',
      disparo: scheduled().disparo,
      input: {
        ...DEFAULT_CAMPAIGN,
        nome: 'Safra 2030',
        whatsappNumberId: 'abababababababababababab',
        oferta: { modo: 'nenhuma', productIds: [] },
        template: { templateId: 'tpl-2', nome: 'boas_vindas', idioma: 'pt_BR', categoria: 'MARKETING', variaveis: {}, midiaCabecalho: null },
        periodo: { inicio: '2030-01-07', fim: '2030-01-31' },
        agenda: { ...DEFAULT_CAMPAIGN.agenda, inicio: new Date('2030-01-08T12:00:00-03:00') },
      },
    }
    renderWizard(complete)
    expect(screen.getByText('Revise as etapas, salve o rascunho e submeta para aprovação.')).toBeTruthy()
    for (const name of ['Etapa 1: Segmento', 'Etapa 2: Oferta', 'Etapa 3: WhatsApp', 'Etapa 4: Agenda']) expect(stepStatus(name)).toBe('done')
    fireEvent.click(screen.getByRole('button', { name: 'Etapa 5: Confirmar' }))
    expect(await screen.findByText('Tudo pronto para submeter.')).toBeTruthy()
  })

  it('regressão #153: o painel lateral mostra o nome do produto da regra de compra e os filtros do Agente Classificador', async () => {
    const P1 = '64b000000000000000000001'
    mocks.get.mockImplementation((url: string) => {
      if (url.endsWith('/products/options')) return ok([{ id: P1, nome: 'Pneu 295' }])
      if (url.endsWith('/classificador/status')) return ok({ ativo: true, classes: [{ id: 'k1', nome: 'Ouro' }] })
      return routeGet(url)
    })
    const segmento = {
      filiais: 'todas',
      filtros: { compraProdutos: [{ tipo: 'comprou', produtos: { productIds: [P1] }, periodoMeses: 6 }], classificador: { classes: ['k1'] } },
    } as unknown as CampaignDetailDto['input']['segmento']
    renderWizard({ ...scheduled(), input: { ...DEFAULT_CAMPAIGN, nome: 'Safra', segmento } })
    // Bloco "Filtros aplicados" do painel (#197), com os nomes resolvidos.
    const applied = await screen.findByRole('list', { name: 'Filtros aplicados' })
    expect(within(applied).getByText('Comprou')).toBeTruthy()
    expect(await within(applied).findByText(/Pneu 295 em 6 meses/)).toBeTruthy()
    expect(await within(applied).findByText(/Classes: Ouro/)).toBeTruthy()
  })

  it('regressão #153: numa campanha salva a Cobertura do estoque aparece uma vez só, no Confirmar', async () => {
    const P1 = '64b000000000000000000001'
    const saldo = { filialId: 'b1', disponivel: 3, reservado: null, emTransito: null, previsaoChegada: null, estoqueMinimo: null, atualizadoEm: '2026-10-23T12:00:00.000Z', situacao: 'disponivel', desatualizado: false }
    mocks.get.mockImplementation((url: string) => {
      if (url.endsWith('/stock/settings')) return ok({ ativo: true, fonte: { nome: 'Planilha', conector: 'planilha' } })
      if (url.endsWith('/stock/lookup')) return ok({ ativo: true, filiais: [{ id: 'b1', nome: 'Matriz' }], clienteFilialId: null, items: [{ productId: P1, sku: 'P1', nome: 'Pneu 295', categoria: '', unidade: 'un', saldos: [saldo] }] })
      return routeGet(url)
    })
    renderWizard({ ...scheduled(), input: { ...DEFAULT_CAMPAIGN, nome: 'Safra', oferta: { modo: 'produtos', productIds: [P1] } } })
    // Fora do Confirmar, o painel acima das etapas não repete a Cobertura (nem consulta o estoque).
    await screen.findByRole('heading', { level: 1, name: /CMP-0001 · Safra/ })
    expect(screen.queryByTestId('campaign-stock-coverage')).toBeNull()
    expect(mocks.get.mock.calls.some(([url]) => String(url).endsWith('/stock/lookup'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Etapa 5: Confirmar' }))
    expect(await screen.findByTestId('campaign-stock-coverage')).toBeTruthy()
    expect(screen.getAllByTestId('campaign-stock-coverage')).toHaveLength(1)
  })

  it('campanha existente: todas as etapas navegáveis pelo stepper e pendências já marcadas ao abrir', async () => {
    renderWizard(scheduled())
    expect(screen.getByRole('heading', { level: 1, name: /CMP-0001 · Safra/ })).toBeTruthy()
    expect(stepStatus('Etapa 1: Segmento')).toBe('done')
    expect(stepStatus('Etapa 2: Oferta')).toBe('pending')
    expect(stepStatus('Etapa 3: WhatsApp')).toBe('pending')
    fireEvent.click(screen.getByRole('button', { name: 'Etapa 5: Confirmar' }))
    await waitFor(() => expect(screen.getByText(/Etapa 5 de 5/)).toBeTruthy())
  })

  it('campanha agendada: aviso de volta ao rascunho, sem controles de disparo (em desenvolvimento)', () => {
    renderWizard({ ...scheduled(), oferta: { id: 'o1', nome: 'Safra', situacao: 'vigente' } })
    expect(screen.getByText(/Salvar alterações cancela o agendamento/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Iniciar agora/ })).toBeNull()
    expect(screen.queryByTestId('dispatch-actions')).toBeNull()
  })

  it('campanha salva com nome curto: Nome já aparece em vermelho ao reabrir, sem precisar sair da etapa', () => {
    renderWizard({ ...scheduled(), status: 'rascunho', statusGravado: 'rascunho', input: { ...DEFAULT_CAMPAIGN, nome: 'Ab' } })
    expect(screen.getByLabelText(/^Nome da campanha/).getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText('Informe ao menos 3 caracteres')).toBeTruthy()
  })

  it('somente leitura (em envio, período já iniciado, template fora da lista): nenhuma pendência nem campo em vermelho', async () => {
    renderWizard({
      ...scheduled(),
      status: 'em_disparo',
      statusGravado: 'em_disparo',
      podeEditar: false,
      motivoBloqueioEdicao: 'Campanha em disparo não pode ser editada.',
      input: {
        ...DEFAULT_CAMPAIGN,
        nome: 'Ab',
        oferta: { modo: 'nenhuma', productIds: [] },
        template: { templateId: 'tpl-sumido', nome: 'antigo', idioma: 'pt_BR', categoria: 'MARKETING', variaveis: {}, midiaCabecalho: null },
        periodo: { inicio: '2020-01-06', fim: '2020-01-31' },
        agenda: { ...DEFAULT_CAMPAIGN.agenda, inicio: new Date('2020-01-07T12:00:00-03:00') },
      },
    })
    for (const name of ['Etapa 1: Segmento', 'Etapa 2: Oferta', 'Etapa 3: WhatsApp', 'Etapa 4: Agenda']) expect(stepStatus(name)).toBe('done')
    expect(stepStatus('Etapa 5: Confirmar')).toBe('todo')
    expect(screen.queryByText(/pendência/)).toBeNull()
    // Sem erro, o campo do DS não marca aria-invalid.
    expect(screen.getByLabelText(/^Nome da campanha/).getAttribute('aria-invalid')).not.toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'Etapa 3: WhatsApp' }))
    await waitFor(() => expect(screen.getByText(/Etapa 3 de 5/)).toBeTruthy())
    expect(document.querySelector('[data-invalid="true"], [aria-invalid="true"]')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Etapa 4: Agenda' }))
    await waitFor(() => expect(screen.getByText(/Etapa 4 de 5/)).toBeTruthy())
    expect(screen.queryByText(/anterior a hoje/)).toBeNull()
    expect(document.querySelector('[aria-invalid="true"]')).toBeNull()
    expect(stepStatus('Etapa 4: Agenda')).toBe('done')
  })

  it('rascunho incompleto aberto sem permissão de editar: stepper sem alerta e campos sem marca', () => {
    mocks.can.mockImplementation((permission: string) => permission !== 'campaigns.edit')
    renderWizard({ ...scheduled(), status: 'rascunho', statusGravado: 'rascunho', disparo: scheduled().disparo, input: { ...DEFAULT_CAMPAIGN, nome: 'Ab' } })
    expect(screen.getAllByRole('button', { name: /^Etapa \d/ }).some((button) => button.getAttribute('data-status') === 'pending')).toBe(false)
    expect(screen.queryByText('Informe ao menos 3 caracteres')).toBeNull()
  })
})

describe('CampaignWizard — alterações não salvas (#59)', () => {
  const draft = (nome: string): CampaignDetailDto => ({ ...scheduled(), id: 'c9', status: 'rascunho', nome, input: { ...DEFAULT_CAMPAIGN, nome } })
  const renderWithMenu = (campaign: CampaignDetailDto | null) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return render(
      <QueryClientProvider client={client}>
        <Link href="/acme/funil">Funil</Link>
        <CampaignWizard campaign={campaign} />
      </QueryClientProvider>,
    )
  }
  const dialogOpen = () => screen.queryByText('Descartar as alterações?') !== null
  const typeIn = async (label: string | RegExp, value: string) => {
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
    await act(async () => {})
  }

  beforeEach(() => {
    mocks.post.mockImplementation((url: string, body: { nome?: string }) =>
      url === '/acme/campaigns' ? ok(draft(body.nome ?? '')) : ok({ clientes: 3, contatos: 5, exclusoes: { foraFiliais: 1, foraFiltros: 0, semWhatsapp: 0, optOut: 0 } }),
    )
  })

  it('trocar de etapa não avisa; o menu abre o aviso e "Salvar rascunho e sair" salva com pendências e segue', async () => {
    renderWithMenu(null)
    await typeIn(/^Nome da campanha/, 'Safra 2026')
    fireEvent.click(screen.getByRole('button', { name: 'Etapa 4: Agenda' }))
    await waitFor(() => expect(screen.getByText(/Etapa 4 de 5/)).toBeTruthy())
    expect(dialogOpen()).toBe(false)

    fireEvent.click(screen.getByRole('link', { name: 'Funil' }))
    expect(dialogOpen()).toBe(true)
    expect(screen.queryByLabelText(/^Nome da campanha/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho e sair' }))
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/acme/funil'))
    expect(mocks.post).toHaveBeenCalledWith('/acme/campaigns', expect.objectContaining({ nome: 'Safra 2026', template: null, offerId: null }))
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it('sem nome, o aviso pede o nome e só salva com ao menos 3 caracteres', async () => {
    renderWithMenu(null)
    await typeIn('Objetivo', 'Vender mais pneus')
    fireEvent.click(screen.getByRole('link', { name: 'Funil' }))
    const save = () => screen.getByRole('button', { name: 'Salvar rascunho e sair' }) as HTMLButtonElement
    expect(save().disabled).toBe(true)
    const field = document.getElementById('campaign-leave-nome') as HTMLInputElement
    fireEvent.change(field, { target: { value: 'Ab' } })
    expect(save().disabled).toBe(true)
    expect(screen.getAllByText('Informe ao menos 3 caracteres').length).toBeGreaterThan(0)
    fireEvent.change(field, { target: { value: 'Abc' } })
    expect(save().disabled).toBe(false)
    fireEvent.click(save())
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/acme/funil'))
    expect(mocks.post).toHaveBeenCalledWith('/acme/campaigns', expect.objectContaining({ nome: 'Abc', objetivo: 'Vender mais pneus' }))
  })

  it('passear pelas etapas sem editar não conta como alteração', async () => {
    renderWithMenu(null)
    for (const step of ['Etapa 2: Oferta', 'Etapa 3: WhatsApp', 'Etapa 4: Agenda', 'Etapa 5: Confirmar']) {
      fireEvent.click(screen.getByRole('button', { name: step }))
      await act(async () => {})
    }
    await waitFor(() => expect(screen.getByText(/Etapa 5 de 5/)).toBeTruthy())
    fireEvent.click(screen.getByRole('link', { name: 'Funil' }))
    expect(dialogOpen()).toBe(false)
  })

  it('descartar segue sem salvar', async () => {
    renderWithMenu(null)
    await typeIn(/^Nome da campanha/, 'Safra 2026')
    fireEvent.click(screen.getByRole('link', { name: 'Funil' }))
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/acme/funil'))
    expect(mocks.post).not.toHaveBeenCalledWith('/acme/campaigns', expect.anything())
  })

  it('campanha agendada: salvar pede antes a volta ao rascunho; cancelar mantém a pessoa no assistente', async () => {
    renderWithMenu(scheduled())
    await typeIn('Objetivo', 'Novo objetivo')
    fireEvent.click(screen.getByRole('link', { name: 'Funil' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho e sair' }))
    expect(await screen.findByText('Salvar e devolver para rascunho?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(dialogOpen()).toBe(false))
    expect(mocks.patch).not.toHaveBeenCalled()
    expect(mocks.push).not.toHaveBeenCalled()
  })

  describe('voltar depois de salvar (ZC-59): a sentinela sai antes do router.replace', () => {
    /** Como no app (proteção no `NavigationGuardProvider` da moldura), com `history.back()` falso que entrega o `popstate`. */
    const renderGuarded = (campaign: CampaignDetailDto | null) => {
      const log: string[] = []
      mocks.replace.mockImplementation((href: string) => log.push(`replace ${href}`))
      vi.spyOn(window.history, 'back').mockImplementation(() => {
        log.push('back')
        window.dispatchEvent(new PopStateEvent('popstate'))
      })
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      render(
        <QueryClientProvider client={client}>
          <NavigationGuardProvider>
            <CampaignWizard campaign={campaign} />
          </NavigationGuardProvider>
        </QueryClientProvider>,
      )
      return log
    }
    const sentinelBefore = (log: string[], replace: string) => {
      expect(log.filter((entry) => entry === 'back')).toHaveLength(1)
      expect(log.indexOf('back')).toBeLessThan(log.indexOf(replace))
    }
    afterEach(() => vi.restoreAllMocks())

    it('campanha nova: salvar o rascunho troca "nova" pela campanha sem deixar a sentinela', async () => {
      const log = renderGuarded(null)
      await typeIn(/^Nome da campanha/, 'Safra 2026')
      fireEvent.click(screen.getByRole('button', { name: /Salvar rascunho/ }))
      await waitFor(() => expect(log).toContain('replace /acme/campanhas/c9'))
      sentinelBefore(log, 'replace /acme/campanhas/c9')
    })

    it('submeter para aprovação volta para a lista sem deixar a sentinela', async () => {
      const complete: CampaignDetailDto = {
        ...scheduled(),
        status: 'rascunho',
        statusGravado: 'rascunho',
        input: {
          ...DEFAULT_CAMPAIGN,
          nome: 'Safra 2030',
          whatsappNumberId: 'abababababababababababab',
          oferta: { modo: 'nenhuma', productIds: [] },
          template: { templateId: 'tpl-2', nome: 'boas_vindas', idioma: 'pt_BR', categoria: 'MARKETING', variaveis: {}, midiaCabecalho: null },
          periodo: { inicio: '2030-01-07', fim: '2030-01-31' },
          agenda: { ...DEFAULT_CAMPAIGN.agenda, inicio: new Date('2030-01-08T12:00:00-03:00') },
        },
      }
      mocks.patch.mockImplementation(() => ok(complete))
      const log = renderGuarded(complete)
      await typeIn('Objetivo', 'Novo objetivo')
      fireEvent.click(screen.getByRole('button', { name: 'Etapa 5: Confirmar' }))
      expect(await screen.findByText('Tudo pronto para submeter.')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: /Submeter para aprovação/ }))
      await waitFor(() => expect(log).toContain('replace /acme/campanhas'))
      sentinelBefore(log, 'replace /acme/campanhas')
    })
  })
})
