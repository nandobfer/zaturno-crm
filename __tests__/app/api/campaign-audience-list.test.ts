import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  company: [] as Array<{ _id: string; documento: string; razaoSocial: string }>,
  scoped: [] as Array<{ _id: string }>,
  scopedFiliais: vi.fn(),
  conversation: vi.fn(),
  message: null as Record<string, unknown> | null,
  campaign: null as Record<string, unknown> | null,
}))
const chain = (value: () => unknown) => {
  const query = { select: () => query, sort: () => query, lean: () => Promise.resolve(value()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn() }))
vi.mock('@/lib/db/models/Client', () => ({
  Client: { find: (filter: Record<string, unknown>) => chain(() => ('$and' in filter ? mocks.scoped : mocks.company)) },
}))
vi.mock('@/features/campaigns/services/audience-service', () => ({ scopedFiliais: mocks.scopedFiliais }))
vi.mock('@/features/clients/services/client-access', () => ({ clientScopeFilter: async () => ({}) }))
vi.mock('@/features/conversations/services/conversation-access', () => ({ findScopedConversation: mocks.conversation }))
vi.mock('@/lib/db/models/Message', () => ({ Message: { findOne: () => chain(() => mocks.message) } }))
vi.mock('@/lib/db/models/Campaign', () => ({ Campaign: { findOne: () => chain(() => mocks.campaign) } }))

import { POST as validate } from '@/app/api/[slug]/campaigns/audience-list/validate/route'
import { GET as conversationCampaign } from '@/app/api/[slug]/conversations/[id]/campaign/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { DomainError } from '@/lib/auth/company-route'
import { companyCtx } from '../../helpers/auth'

const params = { params: Promise.resolve({ slug: 'acme' }) }
const body = (rows: unknown[]) => new NextRequest('http://x', { method: 'POST', body: JSON.stringify({ arquivoNome: 'lista.xlsx', rows }) })
const day = (offset: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + offset * 86_400_000))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.scopedFiliais.mockResolvedValue(null)
  mocks.company = [
    { _id: 'c1', documento: '12345678000190', razaoSocial: 'Fazenda Sol' },
    { _id: 'c2', documento: '98765432000110', razaoSocial: 'Outra Filial' },
  ]
  mocks.scoped = [{ _id: 'c1' }]
})

describe('lista de clientes da campanha (planilha)', () => {
  it('prévia: só os encontrados no seu escopo valem; o resto vem com o motivo', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente']))
    const res = await validate(body([{ cnpj_cpf: '12.345.678/0001-90' }, { cnpj_cpf: '98.765.432/0001-10' }, { cnpj_cpf: '11.111.111/0001-11' }, { cnpj_cpf: '12345678000190' }]), params)
    expect(res.status).toBe(200)
    const { data } = await res.json()
    expect(data.rows.map((row: { status: string; motivo?: string }) => row.motivo ?? row.status)).toEqual(['nova', 'Fora da sua carteira/filial', 'Não encontrado', 'Repetido'])
    expect(data.rows[0]).toMatchObject({ linha: 2, dados: { clientId: 'c1', razaoSocial: 'Fazenda Sol' } })
    expect(data.totais).toEqual({ nova: 1, atualizacao: 0, erro: 3 })
  })

  it('sem campaigns.edit → 403; slug sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['supervisor']))
    expect((await validate(body([{ cnpj_cpf: '1' }]), params)).status).toBe(403)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await validate(body([{ cnpj_cpf: '1' }]), params)).status).toBe(404)
  })
})

describe('regras da campanha no atendimento', () => {
  const route = () => conversationCampaign(new NextRequest('http://x'), { params: Promise.resolve({ slug: 'acme', id: 'a1a1a1a1a1a1a1a1a1a1a1a1' }) })

  it('mostra as regras da campanha de onde a conversa veio, enquanto ela vale', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    mocks.conversation.mockResolvedValue({ _id: 'a1a1a1a1a1a1a1a1a1a1a1a1' })
    mocks.message = { campanhaId: 'k1' }
    mocks.campaign = { _id: 'k1', codigo: 'CMP-0001', nome: 'Safra', regras: 'Pagamento em 3x', periodo: { inicio: day(-5), fim: day(5) }, status: 'concluida' }
    expect((await (await route()).json()).data).toMatchObject({ codigo: 'CMP-0001', regras: 'Pagamento em 3x' })
    mocks.campaign = { ...mocks.campaign, periodo: { inicio: day(-10), fim: day(-1) } }
    expect((await (await route()).json()).data).toBeNull()
  })

  it('conversa fora do escopo → 404; slug sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    mocks.conversation.mockRejectedValue(new DomainError(404, 'Conversa não encontrada'))
    expect((await route()).status).toBe(404)
    mocks.requireCompany.mockRejectedValueOnce(new AuthorizationError(404))
    expect((await route()).status).toBe(404)
  })
})
