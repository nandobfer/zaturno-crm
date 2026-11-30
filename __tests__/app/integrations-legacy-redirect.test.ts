import { describe, expect, it, vi } from 'vitest'

const redirect = vi.hoisted(() => vi.fn((to: string) => { throw Object.assign(new Error('NEXT_REDIRECT'), { to }) }))

vi.mock('next/navigation', () => ({ redirect, notFound: vi.fn(() => { throw new Error('NEXT_NOT_FOUND') }) }))
vi.mock('@/features/integrations/components/IntegrationsCentralPage', () => ({ IntegrationsCentralPage: () => null }))

import IntegracoesPage from '@/app/(admin)/administracao/integracoes/[[...slug]]/page'

const open = (slug: string[], query: Record<string, string> = {}) =>
  IntegracoesPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(query) }).then(
    () => null,
    (error: { to?: string }) => error.to ?? null,
  )

/** ZC-75 (revisão, F2): o endereço salvo da antiga aba "Provedores" por query leva a "Provedores de IA". */
describe('central de integrações — endereços antigos da IA', () => {
  it('ai?aba=provedores e ia?aba=provedores vão para Provedores de IA', async () => {
    expect(await open(['ai'], { aba: 'provedores' })).toBe('/administracao/integracoes/provedores-ia')
    expect(await open(['ia'], { aba: 'provedores' })).toBe('/administracao/integracoes/provedores-ia')
  })

  it('sem a query, ai vai para Agentes e ia abre Agentes; outra aba por query não desvia', async () => {
    expect(await open(['ai'])).toBe('/administracao/integracoes/ia')
    expect(await open(['ia'])).toBeNull()
    expect(await open(['ia'], { aba: 'assistente' })).toBeNull()
    expect(await open(['smtp'], { aba: 'provedores' })).toBeNull()
  })
})
