import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildAuthContext } from '@/lib/auth/context'
import { makeRoleRow, makeUser } from '../../helpers/auth'

const mocks = vi.hoisted(() => ({ auth: null as unknown, audit: vi.fn() }))

vi.mock('@/lib/auth/server', () => ({ getAuthContext: async () => mocks.auth, findActiveCompanyBySlug: vi.fn() }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/logger', () => ({ loggerFor: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) }))

import { screenToolsFor } from '@/features/assistant/server/screen-tools'
import { ASSISTANT_OWN_TOOLS } from '@/features/assistant/server/tool-catalog'
import { groupLabelOf } from '@/features/assistant/tool-tree'
import { screenContextBlock } from '@/features/guides/services/screen-highlight'
import type { HighlightAction, ScreenContext } from '@/features/guides/types'

const identity = { userId: 'u1', authId: 'auth-1', sessionId: 's1', displayName: 'Ana', companySlug: null, companyId: 'cmp1' }
const settings = { disabledTools: [] as string[], confirmationOverrides: {} }
const screen = (alvos: string[]): ScreenContext => ({ caminho: '/acme/dashboard', alvos })

function tools(tela: ScreenContext | null, disabled: string[] = []) {
  const actions: HighlightAction[] = []
  const list = screenToolsFor({ ...settings, disabledTools: disabled }, identity, tela, (action) => actions.push(action))
  const byName = (name: string) => list.find((tool) => tool.name === name)!
  return { list, actions, byName }
}

beforeEach(() => {
  // Só o dashboard básico: sem a aba Time.
  mocks.auth = buildAuthContext(makeUser([], [], { cargos: [makeRoleRow('custom', { permissoes: ['dashboard.view', 'dashboard.results'] })] }))
  mocks.audit.mockReset()
})

describe('realce pedido pelo agente assistente (ZC-24)', () => {
  it('elemento visível da tela: destaca, audita com a empresa e emite a ação para o navegador', async () => {
    const { byName, actions } = tools(screen(['dashboard.filtros', 'dashboard.abas']))
    const result = await byName('tela_destacar').run({ alvos: ['dashboard.filtros'], legenda: 'É aqui que você filtra' })
    expect(result.ok).toBe(true)
    expect(actions).toEqual([{ kind: 'highlight', alvos: ['dashboard.filtros'], legenda: 'É aqui que você filtra' }])
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'DestaqueTela', acao: 'DESTACAR', companyId: 'cmp1', entidadeId: '/{empresa}/dashboard' }))
  })

  it('elemento de outra tela, não visível ou sem permissão: erro com motivo, sem ação nem auditoria', async () => {
    const { byName, actions } = tools(screen(['dashboard.filtros', 'dashboard.aba.time']))
    const other = await byName('tela_destacar').run({ alvos: ['empresa.aba.tema'], legenda: 'x' })
    expect(other).toMatchObject({ ok: false, code: 'TARGET_NOT_ON_SCREEN' })
    const hidden = await byName('tela_destacar').run({ alvos: ['dashboard.painel'], legenda: 'x' })
    expect(hidden).toMatchObject({ ok: false, code: 'TARGET_NOT_VISIBLE' })
    const forbidden = await byName('tela_destacar').run({ alvos: ['dashboard.aba.time'], legenda: 'x' })
    expect(forbidden).toMatchObject({ ok: false, code: 'FORBIDDEN' })
    expect(actions).toEqual([])
    expect(mocks.audit).not.toHaveBeenCalled()
  })

  it('sem contexto de tela não destaca; a lista mostra só o que o perfil vê, marcando o visível', async () => {
    expect(await tools(null).byName('tela_destacar').run({ alvos: ['dashboard.filtros'], legenda: 'x' })).toMatchObject({ ok: false, code: 'SCREEN_UNKNOWN' })
    const listed = JSON.parse((await tools(screen(['dashboard.filtros'])).byName('tela_elementos_listar').run({})).text)
    expect(listed.rota).toBe('/{empresa}/dashboard')
    const ids = listed.elementos.map((item: { id: string }) => item.id)
    expect(ids).toContain('dashboard.filtros')
    expect(ids).not.toContain('dashboard.aba.time')
    expect(listed.elementos.find((item: { id: string }) => item.id === 'dashboard.filtros').visivel).toBe(true)
  })

  it('ferramentas desligadas na configuração do assistente não entram no turno', () => {
    expect(tools(screen([]), ['tela_destacar']).list.map((tool) => tool.name)).toEqual(['tela_elementos_listar'])
  })

  it('metadados: grupo "tela" com rótulo, leitura e escrita sem confirmação por padrão, ajuste do administrador respeitado', () => {
    const meta = ASSISTANT_OWN_TOOLS.filter((tool) => tool.name.startsWith('tela_')).map((tool) => [tool.name, tool.group, tool.risk, tool.permissions])
    expect(meta).toEqual([
      ['tela_elementos_listar', 'tela', 'read', []],
      ['tela_destacar', 'tela', 'write', []],
    ])
    expect(groupLabelOf('tela')).toBe('Tela da pessoa (destaques)')
    expect(tools(screen([])).list.map((tool) => [tool.name, tool.confirms])).toEqual([
      ['tela_elementos_listar', false],
      ['tela_destacar', false],
    ])
    const confirmed = screenToolsFor({ disabledTools: [], confirmationOverrides: { tela_destacar: true } }, identity, screen([]), () => undefined)
    expect(confirmed.find((tool) => tool.name === 'tela_destacar')?.confirms).toBe(true)
  })

  it('contexto do turno: tela aberta, elementos visíveis e o guia/passo à vista', () => {
    const block = screenContextBlock({ ...screen(['dashboard.filtros']), guia: { id: 'g', versao: 1, titulo: 'Conhecendo o dashboard', passo: 2, totalPassos: 5, tituloPasso: 'Filtros', textoPasso: 'Escolha o período' } })
    expect(block).toContain('Tela aberta: Dashboard.')
    expect(block).toContain('Dashboard › filtros')
    expect(block).toContain('passo 2 de 5 ("Filtros": Escolha o período)')
    expect(screenContextBlock(null)).toBe('')
  })
})
