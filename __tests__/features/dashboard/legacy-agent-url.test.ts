import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ companyContext: vi.fn(), redirect: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ getCompanyContext: mocks.companyContext }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
  redirect: (url: string) => {
    mocks.redirect(url)
    throw new Error('NEXT_REDIRECT')
  },
}))

import AgenteVendedorPage from '@/app/[slug]/agente-vendedor/page'
import { legacyAgentUrl } from '@/features/dashboard/utils/legacy-agent-url'

const now = new Date('2026-10-20T15:00:00Z')
const query = (url: string) => Object.fromEntries(new URL(url, 'http://x').searchParams)

describe('endereço antigo do Agente Vendedor', () => {
  it('vai para o dashboard na aba Agente Vendedor, levando os filtros', () => {
    const url = legacyAgentUrl('acme', { motivo: 'produto_nao_encontrado', destino: 'bolsao', grupo: 'controle', segmento: 'qualquer' }, now)
    expect(url.startsWith('/acme/dashboard?')).toBe(true)
    expect(query(url)).toEqual({ aba: 'agente-vendedor', motivo: 'produto_nao_encontrado', destino: 'bolsao', grupo: 'controle' })
  })

  it('períodos antigos viram os do dashboard: 7 → 7 dias, 30 → padrão, 90 → personalizado', () => {
    expect(query(legacyAgentUrl('acme', { periodo: '7' }, now)).periodo).toBe('7d')
    expect(query(legacyAgentUrl('acme', { periodo: '30' }, now)).periodo).toBeUndefined()
    expect(query(legacyAgentUrl('acme', { periodo: '90' }, now))).toMatchObject({ periodo: 'personalizado', de: '2026-07-23', ate: '2026-10-20' })
  })

  it('a página redireciona; slug inexistente ou sem acesso → 404', async () => {
    mocks.companyContext.mockResolvedValue({ companyId: 'c1' })
    await expect(AgenteVendedorPage({ params: Promise.resolve({ slug: 'acme' }), searchParams: Promise.resolve({ periodo: '7' }) })).rejects.toThrow('NEXT_REDIRECT')
    expect(mocks.redirect).toHaveBeenCalledWith('/acme/dashboard?aba=agente-vendedor&periodo=7d')
    mocks.companyContext.mockResolvedValue(null)
    await expect(AgenteVendedorPage({ params: Promise.resolve({ slug: 'nao-existe' }), searchParams: Promise.resolve({}) })).rejects.toThrow('NEXT_NOT_FOUND')
  })
})
