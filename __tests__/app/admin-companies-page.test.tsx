import { describe, expect, it, vi } from 'vitest'

vi.mock('@/features/companies/components/hub/CompanyHub', () => ({ CompanyHub: () => null }))

import EmpresasPage, { metadata } from '@/app/(admin)/administracao/empresas/page'
import { CompanyHub } from '@/features/companies/components/hub/CompanyHub'

describe('página /administracao/empresas (#12)', () => {
  it('entrega o hub de empresas em modo administrativo (cadastro completo, inativas e filtro de status)', () => {
    const element = EmpresasPage() as { type: unknown; props: { mode?: string } }
    expect(element.type).toBe(CompanyHub)
    expect(element.props.mode).toBe('admin')
    expect(metadata.title).toBe('Empresas')
  })
})
