import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  reset: vi.fn(),
}))

vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), loggerFor: () => ({ info: vi.fn(), warn: vi.fn() }) }))
vi.mock('@/features/conversations/services/conversation-reset', () => ({ resetContactConversation: mocks.reset }))

import { POST } from '@/app/api/[slug]/contacts/[contactId]/conversation/reset/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { DomainError } from '@/lib/auth/company-route'
import { companyCtx } from '../../helpers/auth'

const CT = 'c1c1c1c1c1c1c1c1c1c1c1c1'
const params = { params: Promise.resolve({ slug: 'acme', contactId: CT }) }
const post = () => POST(new NextRequest(`http://x/api/acme/contacts/${CT}/conversation/reset`, { method: 'POST' }), params)
const RESULT = { contatoId: CT, conversas: 1, mensagens: 12, eventos: 3, sessoesAgente: 2, memorias: 5, arquivos: 1 }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireCompany.mockResolvedValue(companyCtx(['admin']))
  mocks.reset.mockResolvedValue(RESULT)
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
    expect(mocks.reset).toHaveBeenCalledWith(expect.objectContaining({ companyId: expect.any(String) }), CT)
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
