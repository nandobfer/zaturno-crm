import { describe, expect, it } from 'vitest'
import { buildCrmAssignment, parseCrmAssignment } from '@/lib/auth/assignment'

const A = 'aaaaaaaaaaaaaaaaaaaaaaaa'
const B1 = '111111111111111111111111'

describe('atribuição do CRM (publicMetadata.zaturno)', () => {
  it('lê cargos e vínculos empresa/filial', () => {
    expect(parseCrmAssignment({ roles: ['r1'], extra: { empresas: [{ companyId: A, filiais: [B1] }] } })).toEqual({
      roles: ['r1'],
      extra: { empresas: [{ companyId: A, filiais: [B1], regionais: [] }] },
    })
  })

  it('descarta ids inválidos e empresa repetida (nunca amplia acesso)', () => {
    const parsed = parseCrmAssignment({
      roles: ['r1'],
      extra: { empresas: [{ companyId: 'x' }, { companyId: A, filiais: ['y', B1] }, { companyId: A, filiais: [] }] },
    })
    expect(parsed.extra).toEqual({ empresas: [{ companyId: A, filiais: [B1], regionais: [] }] })
  })

  it('metadado ausente ou quebrado → sem cargos e sem empresas', () => {
    expect(parseCrmAssignment(undefined)).toEqual({ roles: [], extra: { empresas: [] } })
    expect(parseCrmAssignment('{quebrado')).toEqual({ roles: [], extra: { empresas: [] } })
  })

  it('buildCrmAssignment remove cargos repetidos', () => {
    expect(buildCrmAssignment(['r1', 'r1'], [{ companyId: A, filiais: [] }]).roles).toEqual(['r1'])
  })
})
