import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { perfixGrantsFor } from '@/lib/db/migrations/perfix-permissions'

// ZC-71: a versão do Perfix (commit fixado, tags e compare do GitHub) é do módulo `@nandobfer/integracoes/perfix`.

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
