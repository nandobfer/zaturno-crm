import { describe, expect, it, vi } from 'vitest'
import { auditCommandOf, auditCompanyId } from '../../../scripts/lib/audit-company-filter'
import { parseArgs } from '../../../scripts/lib/parse-args'

/** Empresa do script de auditoria por conversa (ZC-88): slug e id são opções separadas. */

const SLUG_HEX = 'abcdef0123456789abcdef01'
const REAL_ID = '6b01a5bb42b68c2b1c6ae9e1'

describe('empresa do filtro de auditoria por conversa', () => {
  it('slug com formato de id é procurado como slug e devolve o _id da empresa, não o próprio texto', async () => {
    const findIdBySlug = vi.fn(async (slug: string) => (slug === SLUG_HEX ? REAL_ID : null))
    await expect(auditCompanyId({ empresa: SLUG_HEX }, findIdBySlug)).resolves.toBe(REAL_ID)
    expect(findIdBySlug).toHaveBeenCalledWith(SLUG_HEX)
  })

  it('--empresa-id usa o id direto, sem consultar slug', async () => {
    const findIdBySlug = vi.fn(async () => null)
    await expect(auditCompanyId({ 'empresa-id': REAL_ID.toUpperCase() }, findIdBySlug)).resolves.toBe(REAL_ID)
    expect(findIdBySlug).not.toHaveBeenCalled()
  })

  it('slug inexistente, id inválido ou as duas opções juntas falham com mensagem clara', async () => {
    await expect(auditCompanyId({ empresa: 'acme' }, async () => null)).rejects.toThrow('Empresa não encontrada pelo slug: acme')
    await expect(auditCompanyId({ 'empresa-id': 'acme' }, async () => null)).rejects.toThrow('Id de empresa inválido')
    await expect(auditCompanyId({ empresa: 'acme', 'empresa-id': REAL_ID }, async () => REAL_ID)).rejects.toThrow('não os dois')
  })

  it('regressão: --empresa-id sem valor (no fim ou antes de outra opção) chega como vazio e é recusado, nunca vira "sem filtro"', async () => {
    const findIdBySlug = vi.fn(async () => REAL_ID)
    for (const argv of [
      ['--sessao', 'abc', '--empresa-id'],
      ['--empresa-id', '--sessao', 'abc'],
    ]) {
      const args = parseArgs(argv)
      expect(args).toMatchObject({ sessao: 'abc', 'empresa-id': '' })
      await expect(auditCompanyId(args, findIdBySlug)).rejects.toThrow('--empresa-id foi informado sem valor.')
    }
  })

  it('regressão: valor em branco (variável vazia) em --empresa-id ou --empresa é recusado', async () => {
    const findIdBySlug = vi.fn(async () => REAL_ID)
    await expect(auditCompanyId(parseArgs(['--sessao', 'abc', '--empresa-id', '   ']), findIdBySlug)).rejects.toThrow('--empresa-id foi informado sem valor.')
    await expect(auditCompanyId({ empresa: '' }, findIdBySlug)).rejects.toThrow('--empresa foi informado sem valor.')
    expect(findIdBySlug).not.toHaveBeenCalled()
  })

  it('regressão: --conversas sem quantidade (no fim, antes de outra opção ou variável vazia) é recusado, nunca lista 10', () => {
    for (const argv of [['--conversas'], ['--conversas', '--email', 'a@b.com'], ['--conversas', '  ']]) {
      expect(() => auditCommandOf(parseArgs(argv))).toThrow('--conversas foi informado sem valor.')
    }
  })

  it('--conversas exige inteiro de 1 a 100; com valor, lista essa quantidade', () => {
    for (const value of ['0', '-3', 'dez', '2.5', '101']) expect(() => auditCommandOf({ conversas: value })).toThrow('--conversas precisa ser um número inteiro de 1 a 100')
    expect(auditCommandOf(parseArgs(['--conversas', '5', '--email', 'a@b.com']))).toEqual({ kind: 'listar', limit: 5, email: 'a@b.com' })
    expect(auditCommandOf(parseArgs(['--sessao', 'abc']))).toEqual({ kind: 'sessao', sessao: 'abc' })
    expect(() => auditCommandOf({})).toThrow('Informe --sessao')
    expect(() => auditCommandOf(parseArgs(['--sessao']))).toThrow('--sessao foi informado sem valor.')
  })

  it('sem empresa, não filtra', async () => {
    await expect(auditCompanyId({}, async () => null)).resolves.toBeNull()
  })
})
