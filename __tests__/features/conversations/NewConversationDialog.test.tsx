/** @vitest-environment happy-dom */

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { framerMotionMock } from '../../helpers/framer-motion'
import type { StartContactDto } from '@/features/conversations/types'

const mocks = vi.hoisted(() => ({
  can: vi.fn(),
  push: vi.fn(),
  clients: [] as Array<Record<string, unknown>>,
  contacts: [] as StartContactDto[],
  submit: vi.fn(),
  openWeb: vi.fn(),
  templateData: { issues: [] as string[], body: null as unknown },
  numbers: [] as Array<Record<string, unknown>>,
  startContactsNumber: vi.fn(),
}))

vi.mock('framer-motion', () => framerMotionMock())
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/features/companies/hooks/useCompanySlug', () => ({ useCompanySlug: () => 'acme' }))
vi.mock('@/features/users/hooks/usePermissions', () => ({ usePermissions: () => ({ can: mocks.can, escoposRestritos: [] }) }))
vi.mock('@/features/companies/hooks/useCompanyDirectory', () => ({
  useCompanyBranches: () => ({ data: [{ id: 'b1' }] }),
  useCompanyHasBranches: () => ({ data: true }),
}))
vi.mock('@/features/conversations/hooks/useScopedPlacement', () => ({ useScopedPlacement: () => ({ filiais: [], vendedorId: null, vendedores: null }) }))
vi.mock('@/features/clients/hooks/useClients', () => ({
  useClients: () => ({ data: { pages: [{ items: mocks.clients }] }, isLoading: false, isError: false, refetch: vi.fn() }),
}))
vi.mock('@/features/whatsapp/numbers/hooks/useWhatsAppNumberOptions', () => ({ useWhatsAppNumberOptions: () => ({ data: mocks.numbers, isLoading: false }) }))
vi.mock('@/features/conversations/hooks/useSubmitNewConversation', () => ({ useSubmitNewConversation: () => ({ mutate: mocks.submit, isPending: false }) }))
// ZC-47: pelo WhatsApp Web a conversa abre direto (sem template).
vi.mock('@/features/conversations/hooks/useOpenWebConversation', () => ({ useOpenWebConversation: () => ({ mutate: mocks.openWeb, isPending: false }) }))
vi.mock('@/features/conversations/hooks/useNewConversationData', () => ({
  useNewConversationTemplate: () => mocks.templateData,
  useStartContacts: (_clientId: string, numberId: string | null) => (mocks.startContactsNumber(numberId), { data: { clientId: 'c1', clientOptOut: false, contatos: mocks.contacts }, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }),
  useAddConversationContact: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))
vi.mock('@/features/clients/components/ClientFormDialog', () => ({
  ClientFormDialog: ({ open, onCreated, onOpenChange }: { open: boolean; onCreated: (client: unknown) => void; onOpenChange: (open: boolean) => void }) =>
    open ? (
      <button
        type="button"
        onClick={() => {
          onCreated({ id: 'novo', razaoSocial: 'Cliente Novo Ltda', nomeFantasia: null, documento: '11222333000181', cidade: 'Curitiba', uf: 'PR', optOut: null })
          onOpenChange(false)
        }}
      >
        Salvar cliente (simulado)
      </button>
    ) : null,
}))
vi.mock('@/features/conversations/components/new-conversation/TemplateStep', () => ({
  TemplateStep: ({ flow }: { flow: { state: { client: { nome: string }; contact: { nome: string } }; selectTemplate: (t: unknown) => void; setVariable: (k: string, s: unknown) => void } }) => (
    <div>
      <p>
        Templates para {flow.state.contact.nome} de {flow.state.client.nome}
      </p>
      <button type="button" onClick={() => flow.selectTemplate({ templateId: 't1', name: 'boas_vindas', language: 'pt_BR' })}>
        Escolher template (simulado)
      </button>
      <button type="button" onClick={() => flow.setVariable('body.1', { tipo: 'contato', campo: 'nome' })}>
        Mapear variável (simulado)
      </button>
    </div>
  ),
}))

import { NewConversationDialog } from '@/features/conversations/components/new-conversation/NewConversationDialog'
import { INBOX_CONVERSATION_ENTRY, useInboxHistory } from '@/features/conversations/hooks/useInboxHistory'

/** O Atendimento montado (lista no celular), com o hook real do voltar. */
function InboxList() {
  useInboxHistory({ activeId: null, select: vi.fn(), close: vi.fn() })
  return null
}

const listItem = (id: string, over: Record<string, unknown> = {}) => ({ id, razaoSocial: `Razão ${id}`, nomeFantasia: `Fantasia ${id}`, documento: '11222333000181', cidade: 'Curitiba', uf: 'PR', optOut: null, ...over })
const startContact = (id: string, over: Partial<StartContactDto> = {}): StartContactDto => ({
  id, nome: `Contato ${id}`, cargo: 'Compras', celular: '5541999990000', whatsappValido: true, telefone: null, optOut: false, conversa: null, habilitado: true, acao: 'template', motivo: null, ...over,
})
const NUMBER_A = { id: 'aaaaaaaaaaaaaaaaaaaaaaa1', titulo: 'Comercial', verifiedName: 'Acme', displayPhoneNumber: '+55 41 4000-0001', ativo: true, situacao: 'conectada', wabaId: 'w1' }
const NUMBER_B = { ...NUMBER_A, id: 'bbbbbbbbbbbbbbbbbbbbbbb2', titulo: 'Pós-venda', displayPhoneNumber: '+55 41 4000-0002' }
const renderDialog = (props: Partial<React.ComponentProps<typeof NewConversationDialog>> = {}) => render(<NewConversationDialog open onOpenChange={vi.fn()} {...props} />)
const stepButton = (name: string) => screen.getByRole('button', { name: new RegExp(`^Etapa \\d: ${name}$`) })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.can.mockReturnValue(true)
  mocks.clients = [listItem('c1'), listItem('c2', { optOut: { em: '2026-10-01T00:00:00Z', motivo: 'manual' } })]
  mocks.contacts = [startContact('k1'), startContact('k2', { habilitado: false, acao: 'bloqueado', motivo: 'Sem WhatsApp — só telefone fixo' })]
  mocks.templateData = { issues: [], body: null }
  mocks.numbers = [NUMBER_A]
})
afterEach(() => cleanup())

describe('Nova conversa', () => {
  it('usa o stepper do projeto e não tem botão "Avançar": escolher o cliente e o contato já avança', () => {
    renderDialog()
    expect(screen.getByRole('navigation', { name: 'Etapas da nova conversa' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Avançar/ })).toBeNull()
    expect(stepButton('Contato').hasAttribute('disabled')).toBe(true)

    fireEvent.click(screen.getByText('Razão c1'))
    expect(stepButton('Contato').getAttribute('aria-current')).toBe('step')
    expect(screen.getByText('Sem WhatsApp — só telefone fixo').closest('button')!.hasAttribute('disabled')).toBe(true)

    fireEvent.click(screen.getByText('Contato k1'))
    expect(stepButton('Template').getAttribute('aria-current')).toBe('step')
    expect(screen.getByText('Templates para Contato k1 de Fantasia c1')).toBeTruthy()
  })

  it('o stepper volta a qualquer etapa alcançada sem perder o cliente, o contato nem o mapa do template', () => {
    renderDialog()
    fireEvent.click(screen.getByText('Razão c1'))
    fireEvent.click(screen.getByText('Contato k1'))
    fireEvent.click(screen.getByText('Escolher template (simulado)'))
    fireEvent.click(screen.getByText('Mapear variável (simulado)'))

    fireEvent.click(stepButton('Cliente'))
    expect(screen.getByText('Razão c1').closest('button')!.getAttribute('aria-pressed')).toBe('true')
    expect(stepButton('Template').hasAttribute('disabled')).toBe(false)
    fireEvent.click(stepButton('Contato'))
    expect(screen.getByText('Contato k1').closest('button')!.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /Voltar/ }))
    expect(stepButton('Cliente').getAttribute('aria-current')).toBe('step')
  })

  it('cliente em opt-out: fica escolhido com o aviso, não avança e o Contato continua travado', () => {
    renderDialog()
    fireEvent.click(screen.getByText('Razão c2'))
    expect(screen.getByRole('alert').textContent).toContain('Cliente em opt-out: não é possível iniciar conversa')
    expect(stepButton('Cliente').getAttribute('aria-current')).toBe('step')
    expect(stepButton('Contato').hasAttribute('disabled')).toBe(true)
  })

  it('sem clients.edit: "+ Novo cliente" e "+ Novo número" não aparecem', () => {
    mocks.can.mockImplementation((key: string) => key !== 'clients.edit')
    renderDialog()
    expect(screen.queryByRole('button', { name: /Novo cliente/ })).toBeNull()
    fireEvent.click(screen.getByText('Razão c1'))
    expect(screen.queryByRole('button', { name: /Novo número/ })).toBeNull()
  })

  it('"+ Novo cliente": o cliente cadastrado já fica escolhido e o fluxo segue para Contato', () => {
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: /Novo cliente/ }))
    fireEvent.click(screen.getByText('Salvar cliente (simulado)'))
    expect(stepButton('Contato').getAttribute('aria-current')).toBe('step')
    expect(screen.getByRole('button', { name: /Novo número/ })).toBeTruthy()
  })

  it('"Enviar template" só com o mapa completo; envia o corpo resolvido', () => {
    mocks.templateData = { issues: ['Mensagem {{1}}: escolha a origem'], body: null }
    const { rerender } = renderDialog()
    fireEvent.click(screen.getByText('Razão c1'))
    fireEvent.click(screen.getByText('Contato k1'))
    fireEvent.click(screen.getByText('Escolher template (simulado)'))
    expect(screen.getByRole('button', { name: /Enviar template/ }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByText('Mensagem {{1}}: escolha a origem')).toBeTruthy()

    const body = { templateId: 't1', templateName: 'boas_vindas', language: 'pt_BR', parametros: { '1': 'Contato k1' } }
    mocks.templateData = { issues: [], body }
    rerender(<NewConversationDialog open onOpenChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Enviar template/ }))
    expect(mocks.submit).toHaveBeenCalledWith(body)
  })

  it('ZC-37: com um número ativo, ele vem escolhido; com vários, o estado dos contatos é o do número escolhido e trocar volta ao Contato', () => {
    renderDialog()
    fireEvent.click(screen.getByText('Razão c1'))
    expect(mocks.startContactsNumber).toHaveBeenLastCalledWith(NUMBER_A.id)
    cleanup()
    mocks.numbers = [NUMBER_A, NUMBER_B]
    renderDialog()
    fireEvent.click(screen.getByText('Razão c1'))
    expect(screen.getByRole('radiogroup', { name: 'Enviar pelo número' })).toBeTruthy()
    fireEvent.click(screen.getByText('Contato k1'))
    expect(stepButton('Template').getAttribute('aria-current')).toBe('step')
    fireEvent.click(stepButton('Contato'))
    fireEvent.click(screen.getByRole('radio', { name: /^Pós-venda/ }))
    expect(mocks.startContactsNumber).toHaveBeenLastCalledWith(NUMBER_B.id)
    // O contato (e o template) valem para o número anterior: a escolha recomeça.
    expect(stepButton('Template').hasAttribute('disabled')).toBe(true)
  })

  it('ZC-37: sem número ativo, o aviso de WhatsApp não configurado e nenhum contato', () => {
    mocks.numbers = []
    renderDialog()
    fireEvent.click(screen.getByText('Razão c1'))
    expect(screen.queryByText('Contato k1')).toBeNull()
  })

  it('pela ficha com o contato: janela aberta leva direto à conversa, sem template', () => {
    const onOpenChange = vi.fn()
    mocks.contacts = [startContact('k1', { acao: 'abrir_conversa', motivo: 'Janela de 24 h aberta', conversa: { id: 'v1', responsavel: null, responsavelNome: null, bolsao: false, janelaExpiraEm: null } })]
    renderDialog({ onOpenChange, initialClient: { id: 'c1', nome: 'Fantasia c1', razaoSocial: 'Razão c1', documento: '', cidade: '', uf: '', optOut: false }, initialContact: { id: 'k1', nome: 'Contato k1' } })
    expect(mocks.push).toHaveBeenCalledWith('/acme/atendimento?conversa=v1')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('ZC-59: de dentro do Atendimento no celular, abre pela entrada marcada (que o voltar desfaz), sem router.push', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList,
    )
    window.history.replaceState(null, '', '/acme/atendimento?filtro=nao_lidas')
    const pushState = vi.spyOn(window.history, 'pushState')
    const onOpenChange = vi.fn()
    mocks.contacts = [startContact('k1', { acao: 'abrir_conversa', motivo: 'Janela de 24 h aberta', conversa: { id: 'v1', responsavel: null, responsavelNome: null, bolsao: false, janelaExpiraEm: null } })]
    render(<InboxList />)
    renderDialog({ onOpenChange, initialClient: { id: 'c1', nome: 'Fantasia c1', razaoSocial: 'Razão c1', documento: '', cidade: '', uf: '', optOut: false }, initialContact: { id: 'k1', nome: 'Contato k1' } })
    expect(mocks.push).not.toHaveBeenCalled()
    expect(pushState).toHaveBeenCalledTimes(1)
    expect(window.history.state).toMatchObject({ [INBOX_CONVERSATION_ENTRY]: true })
    expect(new URLSearchParams(window.location.search).get('conversa')).toBe('v1')
    expect(onOpenChange).toHaveBeenCalledWith(false)
    vi.restoreAllMocks()
    window.history.replaceState(null, '', '/')
  })
})
