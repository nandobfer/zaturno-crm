import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { describeUpdate, pinnedRefOf, shortRef } from '@/features/perfix/version'
import { checkPerfixUpdate } from '@/features/perfix/server/version-check'
import { perfixGrantsFor } from '@/lib/db/migrations/perfix-permissions'

const SHA = '0123456789abcdef0123456789abcdef01234567'

describe('versão do Perfix em uso (ZC-71)', () => {
  it('lê o commit fixado na dependência do GitHub e encurta para a tela', () => {
    expect(pinnedRefOf(`github:nandobfer/Perfix#${SHA}`)).toBe(SHA)
    expect(pinnedRefOf('github:nandobfer/Perfix#v0.2.0')).toBe('v0.2.0')
    expect(pinnedRefOf('^0.2.0')).toBeNull()
    expect(pinnedRefOf(undefined)).toBeNull()
    expect(shortRef(SHA)).toBe('0123456')
    expect(shortRef('v0.2.0')).toBe('v0.2.0')
  })

  it('compara com a última tag e a main pela API pública do GitHub', async () => {
    const fetcher = vi.fn(async (url: string) =>
      Response.json(String(url).includes('/tags') ? [{ name: 'v0.3.0', commit: { sha: 'f'.repeat(40) } }] : { ahead_by: 4 }),
    ) as unknown as typeof fetch
    const check = await checkPerfixUpdate(SHA, { fetcher, now: 1 })
    expect(check).toMatchObject({ status: 'ok', latestTag: { name: 'v0.3.0' }, behindMain: 4, atLatestTag: false })
    expect(describeUpdate(check)).toEqual({ tone: 'warning', text: 'Há versão nova: 4 commit(s) à frente na main. A última tag publicada é v0.3.0.' })
    // Dentro de 1 h, o resultado vem do cache (sem nova consulta).
    await checkPerfixUpdate(SHA, { fetcher, now: 2 })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('GitHub fora do ar vira aviso na tela, nunca erro', async () => {
    const fetcher = vi.fn(async () => new Response('limite', { status: 403 })) as unknown as typeof fetch
    const check = await checkPerfixUpdate('outro-ref', { fetcher, now: 10 })
    expect(check.status).toBe('error')
    expect(describeUpdate(check)).toEqual({ tone: 'neutral', text: 'Não foi possível verificar versão nova' })
  })
})

describe('migração das permissões do perfil padrão (Autenticação → Perfix)', () => {
  it('quem via/editava a Autenticação ganha o equivalente no Perfix, sem duplicar', () => {
    expect(perfixGrantsFor({ permissoes: ['integrations.auth.view'] })).toEqual(['integrations.perfix.view'])
    expect(perfixGrantsFor({ permissoes: ['integrations.auth.view', 'integrations.auth.edit'] })).toEqual(['integrations.perfix.view', 'integrations.perfix.edit'])
    expect(perfixGrantsFor({ permissoes: ['integracao-auth'] })).toEqual(['integrations.perfix.view', 'integrations.perfix.edit'])
    expect(perfixGrantsFor({ permissoes: ['integrations.auth.view', 'integrations.perfix.view'] })).toEqual([])
  })

  it('coringa, grupo de integrações e perfis sem a Autenticação não mudam', () => {
    expect(perfixGrantsFor({ permissoes: ['*'] })).toEqual([])
    expect(perfixGrantsFor({ permissoes: ['integracoes'] })).toEqual([])
    expect(perfixGrantsFor({ permissoes: ['integrations.smtp.view'] })).toEqual([])
    expect(perfixGrantsFor({})).toEqual([])
  })
})
