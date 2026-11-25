import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  reset: vi.fn(),
  options: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
vi.mock('@/features/conversations/services/conversation-reset', () => ({ resetContactConversation: mocks.reset, getContactResetOptions: mocks.options }))

import { GET, POST } from '@/app/api/[slug]/contacts/[contactId]/conversation/reset/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { DomainError } from '@/lib/auth/company-route'
import { companyCtx } from '../../helpers/auth'

const CT = 'c1c1c1c1c1c1c1c1c1c1c1c1'
const params = { params: Promise.resolve({ slug: 'acme', contactId: CT }) }
const URL_RESET = `http://x/api/acme/contacts/${CT}/conversation/reset`
const post = (body?: unknown) =>
  POST(new NextRequest(URL_RESET, { method: 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }) }), params)
const get = () => GET(new NextRequest(URL_RESET), params)
const N1 = 'a1a1a1a1a1a1a1a1a1a1a1a1'
const RESULT = { contatoId: CT, numero: 'todos', conversas: 1, mensagens: 12, eventos: 3, sessoesAgente: 2, memoriasApagadas: true, memorias: 5, arquivos: 1 }
const OPTIONS = {
  contato: { id: CT, nome: 'Fulano' },
  precisaNumero: true,
  numeros: [
    { numero: N1, rotulo: 'Comercial', numeroExibicao: '+55 11 90000-0001', situacao: 'ativo', mensagens: 4 },
    { numero: 'todos', rotulo: 'Todos os números', numeroExibicao: null, situacao: null, mensagens: 4 },
  ],
  memorias: { quantidade: 2 },
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
  mocks.reset.mockResolvedValue(RESULT)
  mocks.options.mockResolvedValue(OPTIONS)
})

describe('POST /api/{slug}/contacts/{contactId}/conversation/reset (ZC-42)', () => {
  it('sem sessão → 401; slug inexistente ou sem acesso → 404; nada é resetado', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(401))
    expect((await post()).status).toBe(401)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await post()).status).toBe(404)
    expect(mocks.reset).not.toHaveBeenCalled()
  })

  it('sem conversations.reset (nenhum perfil de fábrica além do Administrador) → 403 sem apagar nada', async () => {
    for (const role of ['diretoria', 'gerente', 'supervisor', 'vendedor']) {
      mocks.requireCompany.mockResolvedValueOnce(companyCtx([role]))
      expect((await post()).status, role).toBe(403)
    }
    expect(mocks.reset).not.toHaveBeenCalled()
  })

  it('Administrador → 200 com as quantidades apagadas', async () => {
    const response = await post()
    expect(response.status).toBe(200)
    expect((await response.json()).data).toEqual(RESULT)
    expect(mocks.reset).toHaveBeenCalledWith(expect.objectContaining({ companyId: expect.any(String) }), CT, {})
  })

  it('por número: repassa numero e apagarMemorias ao serviço', async () => {
    const response = await post({ numero: N1, apagarMemorias: false })
    expect(response.status).toBe(200)
    expect(mocks.reset).toHaveBeenCalledWith(expect.anything(), CT, { numero: N1, apagarMemorias: false })
    await post({ numero: 'sem' })
    expect(mocks.reset).toHaveBeenLastCalledWith(expect.anything(), CT, { numero: 'sem' })
  })

  it('numero inválido ou apagarMemorias não booleano → 400 sem resetar', async () => {
    expect((await post({ numero: 'comercial' })).status).toBe(400)
    expect((await post({ apagarMemorias: 'sim' })).status).toBe(400)
    expect(mocks.reset).not.toHaveBeenCalled()
  })

  it('número ou escolha das memórias faltando → 422 com o código do serviço', async () => {
    mocks.reset.mockRejectedValueOnce(new DomainError(422, 'Escolha o número da conversa: Comercial, Suporte ou todos os números.', 'WHATSAPP_NUMBER_REQUIRED'))
    const first = await post()
    expect(first.status).toBe(422)
    expect((await first.json()).code).toBe('WHATSAPP_NUMBER_REQUIRED')
    mocks.reset.mockRejectedValueOnce(new DomainError(422, 'Diga se as memórias saem.', 'MEMORY_CHOICE_REQUIRED'))
    const second = await post({ numero: N1 })
    expect(second.status).toBe(422)
    expect((await second.json()).code).toBe('MEMORY_CHOICE_REQUIRED')
  })

  it('erro do serviço (contato fora do escopo, Engramind fora) volta com o status e a mensagem', async () => {
    mocks.reset.mockRejectedValueOnce(new DomainError(404, 'Contato não encontrado'))
    expect((await post()).status).toBe(404)
    mocks.reset.mockRejectedValueOnce(new DomainError(503, 'Engramind indisponível no momento. Tente novamente em instantes.', 'ENGRAMIND_UNAVAILABLE'))
    const response = await post()
    expect(response.status).toBe(503)
    expect((await response.json()).error).toBe('Engramind indisponível no momento. Tente novamente em instantes.')
  })
})

describe('GET /api/{slug}/contacts/{contactId}/conversation/reset (opções, ZC-42)', () => {
  it('sem sessão → 401; slug inexistente ou sem acesso → 404', async () => {
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(401))
    expect((await get()).status).toBe(401)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await get()).status).toBe(404)
    expect(mocks.options).not.toHaveBeenCalled()
  })

  it('sem conversations.reset → 403', async () => {
    for (const role of ['diretoria', 'gerente', 'supervisor', 'vendedor']) {
      mocks.requireCompany.mockResolvedValueOnce(companyCtx([role]))
      expect((await get()).status, role).toBe(403)
    }
    expect(mocks.options).not.toHaveBeenCalled()
  })

  it('Administrador → 200 com as opções, sem credencial do número', async () => {
    const response = await get()
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.data).toEqual(OPTIONS)
    expect(JSON.stringify(body)).not.toMatch(/accessToken|appSecret|pin/i)
    expect(mocks.options).toHaveBeenCalledWith(expect.objectContaining({ companyId: expect.any(String) }), CT)
  })
})
