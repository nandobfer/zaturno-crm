import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

type Row = Record<string, unknown> & { _id: string; status: string; historico: unknown[] }

const mocks = vi.hoisted(() => ({
  requireCompany: vi.fn(),
  rows: [] as Row[],
  recordAudit: vi.fn(),
  publish: vi.fn(),
  evaluate: vi.fn(),
  settings: null as Record<string, unknown> | null,
  visitsOn: false,
}))

const str = (value: unknown) => (value === null || value === undefined ? null : String(value))
function matches(row: Row, filter: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([key, condition]) => {
    if (key === '$and') return (condition as Record<string, unknown>[]).every((part) => matches(row, part))
    if (key === '$or') return (condition as Record<string, unknown>[]).some((part) => matches(row, part))
    // Campo lista: casa quando algum item é igual.
    if (Array.isArray(row[key])) return (row[key] as unknown[]).map(str).includes(str(condition))
    const value = str(row[key])
    if (condition && typeof condition === 'object' && !('toHexString' in condition)) {
      const ops = condition as Record<string, unknown[]>
      if ('$in' in ops) return ops.$in!.map(str).includes(value)
      if ('$nin' in ops) return !ops.$nin!.map(str).includes(value)
    }
    return value === str(condition)
  })
}
const chain = (rows: () => unknown) => {
  let from = 0
  let size = Infinity
  const page = () => {
    const found = rows()
    return Array.isArray(found) ? found.slice(from, from + size) : found
  }
  const query = { select: () => query, sort: () => query, skip: (n: number) => ((from = n), query), limit: (n: number) => ((size = n), query), lean: () => Promise.resolve(page()) }
  return query
}

vi.mock('@/lib/db', () => ({ dbConnect: vi.fn() }))
// Lote pequeno para testar o limite do "Ignorar os N filtrados" (#287) sem milhares de linhas.
vi.mock('@/features/alerts/constants', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/features/alerts/constants')>()), ALERT_BULK_LIMIT: 3 }))
vi.mock('@/lib/auth/server', () => ({ requireCompany: mocks.requireCompany }))
vi.mock('@/lib/logger', () => ({ logApiError: vi.fn(), logger: { info: vi.fn(), error: vi.fn() }, loggerFor: () => ({ info: vi.fn(), error: vi.fn() }) }))
vi.mock('@/lib/audit/record', () => ({ recordAudit: mocks.recordAudit }))
vi.mock('@/features/users/services/company-members', () => ({ memberNames: async () => new Map([['999999999999999999999999', 'Usuário Teste']]) }))
vi.mock('@/features/alerts/services/alert-engine', () => ({ publishAlertsChanged: mocks.publish, evaluateCompanyAlerts: mocks.evaluate }))
vi.mock('@/features/visits/services/visit-settings-service', () => ({ getVisitSettings: async () => ({ ativo: mocks.visitsOn, ciclo: { alta: 15, media: 30, baixa: 60, sem_compra: 90 } }) }))
vi.mock('@/lib/db/models/AlertSettings', () => ({
  AlertSettings: {
    findOne: () => chain(() => mocks.settings),
    findOneAndUpdate: (_filter: unknown, update: { $set: Record<string, unknown> }) => chain(() => (mocks.settings = { _id: 's1', ...update.$set })),
  },
}))
vi.mock('@/lib/db/models/Alert', () => ({
  Alert: {
    find: (filter: Record<string, unknown>) => chain(() => mocks.rows.filter((row) => matches(row, filter))),
    findOne: (filter: Record<string, unknown>) => chain(() => mocks.rows.find((row) => matches(row, filter)) ?? null),
    countDocuments: async (filter: Record<string, unknown>) => mocks.rows.filter((row) => matches(row, filter)).length,
    distinct: async (field: string, filter: Record<string, unknown>) => [...new Set(mocks.rows.filter((row) => matches(row, filter)).map((row) => row[field]))],
    findOneAndUpdate: (filter: Record<string, unknown>, update: { $set: Record<string, unknown>; $push: { historico: unknown } }) =>
      chain(() => {
        const row = mocks.rows.find((item) => matches(item, filter))
        if (!row) return null
        Object.assign(row, update.$set)
        row.historico = [...row.historico, update.$push.historico]
        return row
      }),
    updateMany: async (filter: Record<string, unknown>, update: { $set: Record<string, unknown>; $push: { historico: unknown } }) => {
      const found = mocks.rows.filter((item) => matches(item, filter))
      for (const row of found) {
        Object.assign(row, update.$set)
        row.historico = [...row.historico, update.$push.historico]
      }
      return { modifiedCount: found.length }
    },
  },
}))

import { GET as LIST } from '@/app/api/[slug]/alerts/route'
import { GET as SUMMARY } from '@/app/api/[slug]/alerts/summary/route'
import { POST as RESOLVE } from '@/app/api/[slug]/alerts/[id]/resolve/route'
import { POST as IGNORE } from '@/app/api/[slug]/alerts/[id]/ignore/route'
import { POST as BULK_IGNORE } from '@/app/api/[slug]/alerts/bulk-ignore/route'
import { GET as SETTINGS, PUT as SAVE_SETTINGS } from '@/app/api/[slug]/settings/alerts/route'
import { AuthorizationError } from '@/lib/auth/errors'
import { companyCtx, IDS } from '../../helpers/auth'

const OTHER = '888888888888888888888888'
const params = { params: Promise.resolve({ slug: 'acme' }) }
const idParams = (id: string) => ({ params: Promise.resolve({ slug: 'acme', id }) })
const get = (query = '') => new NextRequest(`http://x/api/acme/alerts${query}`)
const post = (payload: unknown = {}) => new NextRequest('http://x/api/acme/alerts/x', { method: 'POST', body: JSON.stringify(payload) })

const alert = (id: string, overrides: Record<string, unknown> = {}): Row => ({
  _id: id,
  companyId: IDS.companyA,
  tipo: 'atividade_vencida',
  chave: `${id}:2026-11-01`,
  status: 'aberto',
  faixa: 'agir_agora',
  faixaOrdem: 0,
  responsavelId: IDS.user,
  filialId: IDS.branch1,
  ref: { tipo: 'task', id, clientId: null, leadId: null },
  titulo: `Alerta ${id.slice(0, 2)}`,
  porque: 'A tarefa venceu em 01/11.',
  problemaDesde: new Date('2026-11-02T03:00:00Z'),
  abertoEm: new Date('2026-11-02T03:00:00Z'),
  fechadoEm: null,
  fechamento: null,
  historico: [{ tipo: 'criado', em: new Date('2026-11-02T03:00:00Z'), porId: null, porNome: 'Rotina de alertas' }],
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.settings = null
  mocks.visitsOn = false
  mocks.rows = [
    alert('a1aaaaaaaaaaaaaaaaaaaaaa'),
    alert('a2aaaaaaaaaaaaaaaaaaaaaa', { responsavelId: OTHER }),
    alert('a3aaaaaaaaaaaaaaaaaaaaaa', { responsavelId: null, tipo: 'lead_sem_responsavel' }),
    alert('a4aaaaaaaaaaaaaaaaaaaaaa', { responsavelId: OTHER, filialId: IDS.branch2 }),
  ]
})

describe('central de alertas: tela, sino e ações (#166)', () => {
  it('Vendedor vê só os próprios (sem Equipe: 403); alerta de outra pessoa → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    const list = (await (await LIST(get(), params)).json()).data
    expect(list.itens.map((item: { id: string }) => item.id)).toEqual(['a1aaaaaaaaaaaaaaaaaaaaaa'])
    expect(list.podeVerEquipe).toBe(false)
    expect((await LIST(get('?visao=equipe'), params)).status).toBe(403)
    const summary = (await (await SUMMARY(get(), params)).json()).data
    expect(summary).toMatchObject({ meus: 1, equipe: null, podeVerEquipe: false })
    expect((await RESOLVE(post(), idParams('a2aaaaaaaaaaaaaaaaaaaaaa'))).status).toBe(404)
  })

  it('lista em páginas de 50: temMais indica a próxima e a pagina=1 traz o resto, com a contagem da aba inteira', async () => {
    mocks.rows = Array.from({ length: 52 }, (_, index) => alert(`b${String(index).padStart(23, '0')}`))
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    const first = (await (await LIST(get(), params)).json()).data
    expect(first.itens).toHaveLength(50)
    expect(first.temMais).toBe(true)
    expect(first.contagem.abertos).toBe(52)
    const second = (await (await LIST(get('?pagina=1'), params)).json()).data
    expect(second.itens).toHaveLength(2)
    expect(second.temMais).toBe(false)
    expect((await LIST(get('?pagina=-1'), params)).status).toBe(400)
  })

  it('regressão: documento de tipo desconhecido na coleção (outro sistema) não derruba a lista nem o sino', async () => {
    mocks.rows.push(alert('a9aaaaaaaaaaaaaaaaaaaaaa', { tipo: 'lead_sem_acao' }), alert('a8aaaaaaaaaaaaaaaaaaaaaa', { tipo: 'lead_sem_acao', responsavelId: OTHER }))
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente'], [IDS.branch1]))
    const mine = await LIST(get(), params)
    expect(mine.status).toBe(200)
    expect((await mine.json()).data.itens.map((item: { id: string }) => item.id)).toEqual(['a1aaaaaaaaaaaaaaaaaaaaaa'])
    const team = (await (await LIST(get('?visao=equipe'), params)).json()).data
    expect(team.contagem.abertos).toBe(3)
    expect((await (await SUMMARY(get(), params)).json()).data).toMatchObject({ meus: 1, equipe: 3 })
  })

  it('Gerente vê na Equipe os alertas das filiais dele, inclusive os sem responsável', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente'], [IDS.branch1]))
    const list = (await (await LIST(get('?visao=equipe'), params)).json()).data
    expect(list.itens.map((item: { id: string }) => item.id).sort()).toEqual(['a1aaaaaaaaaaaaaaaaaaaaaa', 'a2aaaaaaaaaaaaaaaaaaaaaa', 'a3aaaaaaaaaaaaaaaaaaaaaa'])
    expect(list.itens.find((item: { id: string }) => item.id === 'a3aaaaaaaaaaaaaaaaaaaaaa').responsavelNome).toBeNull()
    expect(list.contagem).toEqual({ abertos: 3, resolvidos: 0, ignorados: 0 })
    const other = list.itens.find((item: { id: string }) => item.id === 'a2aaaaaaaaaaaaaaaaaaaaaa')
    expect(other.ref.href).toBe('/acme/tarefas?visao=equipe')
    expect(list.itens.find((item: { id: string }) => item.id === 'a1aaaaaaaaaaaaaaaaaaaaaa').ref.href).toBe('/acme/tarefas')
    const semDono = (await (await LIST(get('?visao=equipe&responsavel=sem'), params)).json()).data
    expect(semDono.itens.map((item: { id: string }) => item.id)).toEqual(['a3aaaaaaaaaaaaaaaaaaaaaa'])
    const summary = (await (await SUMMARY(get(), params)).json()).data
    expect(summary).toMatchObject({ meus: 1, equipe: 3, podeVerEquipe: true })
  })

  it('Marcar como resolvido fecha com histórico, auditoria e tempo real; de novo → 409 "Este alerta já foi fechado"', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    const res = await RESOLVE(post(), idParams('a1aaaaaaaaaaaaaaaaaaaaaa'))
    expect(res.status).toBe(200)
    const dto = (await res.json()).data
    expect(dto).toMatchObject({ status: 'resolvido', fechamento: { porNome: 'Usuário Teste', motivo: null } })
    expect(dto.historico[0]).toMatchObject({ tipo: 'resolvido', porNome: 'Usuário Teste' })
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, entidade: 'Alerta', depois: expect.objectContaining({ status: 'resolvido' }) }))
    expect(mocks.publish).toHaveBeenCalledWith(IDS.companyA, [IDS.branch1], [IDS.user])
    const again = await RESOLVE(post(), idParams('a1aaaaaaaaaaaaaaaaaaaaaa'))
    expect(again.status).toBe(409)
    expect((await again.json()).error).toBe('Este alerta já foi fechado')
  })

  it('Ignorar exige o motivo e, em "Outro", o detalhe; o motivo fica no fechamento', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    const target = idParams('a1aaaaaaaaaaaaaaaaaaaaaa')
    expect(JSON.stringify(await (await IGNORE(post({}), target)).json())).toContain('Escolha o motivo')
    expect(JSON.stringify(await (await IGNORE(post({ motivo: 'outro' }), target)).json())).toContain('Conte o motivo')
    const res = await IGNORE(post({ motivo: 'cliente_aguardar', detalhe: 'Retorno combinado para 05/11' }), target)
    const ignored = (await res.json()).data
    expect(ignored).toMatchObject({ status: 'ignorado', fechamento: { motivo: 'cliente_aguardar', motivoLabel: 'O cliente pediu para aguardar', detalhe: 'Retorno combinado para 05/11' } })
    expect(ignored.historico[0]).toMatchObject({ tipo: 'ignorado', motivoLabel: 'O cliente pediu para aguardar', detalhe: 'Retorno combinado para 05/11' })
  })

  it('slug sem acesso → 404', async () => {
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await LIST(get(), params)).status).toBe(404)
    expect((await SUMMARY(get(), params)).status).toBe(404)
  })
})

describe('Ignorar os N filtrados (#287)', () => {
  const bulk = (payload: unknown) => BULK_IGNORE(new NextRequest('http://x/api/acme/alerts/bulk-ignore', { method: 'POST', body: JSON.stringify(payload) }), params)
  const statusOf = (id: string) => mocks.rows.find((row) => row._id === id)!.status

  it('Gerente ignora os abertos do Tipo nas filiais dele, com histórico "em lote", uma auditoria e um evento; não sai do escopo', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente'], [IDS.branch1]))
    const res = await bulk({ visao: 'equipe', tipo: 'atividade_vencida', motivo: 'ja_tratei' })
    expect(res.status).toBe(200)
    expect((await res.json()).data).toEqual({ ignorados: 2, restantes: false })
    expect(statusOf('a1aaaaaaaaaaaaaaaaaaaaaa')).toBe('ignorado')
    expect(statusOf('a2aaaaaaaaaaaaaaaaaaaaaa')).toBe('ignorado')
    // Outro tipo e outra filial ficam como estavam.
    expect(statusOf('a3aaaaaaaaaaaaaaaaaaaaaa')).toBe('aberto')
    expect(statusOf('a4aaaaaaaaaaaaaaaaaaaaaa')).toBe('aberto')
    const row = mocks.rows[0]!
    expect(row.fechamento).toMatchObject({ motivo: 'ja_tratei', detalhe: null, emLote: true })
    expect(row.historico.at(-1)).toMatchObject({ tipo: 'ignorado', motivo: 'ja_tratei', emLote: true })
    expect(mocks.recordAudit).toHaveBeenCalledTimes(1)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ companyId: IDS.companyA, entidade: 'Alerta', entidadeId: 'lote', depois: expect.objectContaining({ quantidade: 2, motivo: 'ja_tratei', filtros: { visao: 'equipe', tipo: 'atividade_vencida', responsavel: null } }) }))
    expect(mocks.publish).toHaveBeenCalledTimes(1)
    const [, filiais, usuarios] = mocks.publish.mock.calls[0]!
    expect([...filiais]).toEqual([IDS.branch1])
    expect([...usuarios].sort()).toEqual([IDS.user, OTHER].sort())
    // O detalhe mostra "em lote"; repetir não acha mais nada aberto.
    const dto = (await (await LIST(get('?visao=equipe&aba=ignorados'), params)).json()).data.itens[0]
    expect(dto.fechamento.emLote).toBe(true)
    expect(dto.historico[0]).toMatchObject({ tipo: 'ignorado', emLote: true })
    expect((await (await bulk({ visao: 'equipe', tipo: 'atividade_vencida', motivo: 'ja_tratei' })).json()).data).toEqual({ ignorados: 0, restantes: false })
  })

  it('respeita o Responsável na Equipe; na visão Meus, só os da pessoa', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente'], [IDS.branch1]))
    expect((await (await bulk({ visao: 'equipe', tipo: 'atividade_vencida', responsavel: OTHER, motivo: 'nao_se_aplica' })).json()).data.ignorados).toBe(1)
    expect(statusOf('a2aaaaaaaaaaaaaaaaaaaaaa')).toBe('ignorado')
    expect(statusOf('a1aaaaaaaaaaaaaaaaaaaaaa')).toBe('aberto')
    expect((await (await bulk({ visao: 'meus', tipo: 'atividade_vencida', responsavel: OTHER, motivo: 'nao_se_aplica' })).json()).data.ignorados).toBe(1)
    expect(statusOf('a1aaaaaaaaaaaaaaaaaaaaaa')).toBe('ignorado')
  })

  it('acima do limite do lote ignora o limite e avisa que restam outros', async () => {
    mocks.rows = Array.from({ length: 4 }, (_, index) => alert(`c${String(index).padStart(23, '0')}`))
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente'], [IDS.branch1]))
    expect((await (await bulk({ visao: 'meus', tipo: 'atividade_vencida', motivo: 'ja_tratei' })).json()).data).toEqual({ ignorados: 3, restantes: true })
    expect(mocks.rows.filter((row) => row.status === 'aberto')).toHaveLength(1)
  })

  it('selecionados: sem exigir Tipo, ignora só os abertos que a pessoa vê; id fora do escopo ou inexistente é descartado', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente'], [IDS.branch1]))
    const ids = ['a1aaaaaaaaaaaaaaaaaaaaaa', 'a3aaaaaaaaaaaaaaaaaaaaaa', 'a4aaaaaaaaaaaaaaaaaaaaaa', 'ffffffffffffffffffffffff']
    expect((await (await bulk({ visao: 'meus', ids, motivo: 'ja_tratei' })).json()).data).toEqual({ ignorados: 2, restantes: false })
    expect(statusOf('a1aaaaaaaaaaaaaaaaaaaaaa')).toBe('ignorado')
    // Sem responsável na filial dele: vale mesmo pedindo pela visão Meus.
    expect(statusOf('a3aaaaaaaaaaaaaaaaaaaaaa')).toBe('ignorado')
    expect(statusOf('a4aaaaaaaaaaaaaaaaaaaaaa')).toBe('aberto')
    expect(statusOf('a2aaaaaaaaaaaaaaaaaaaaaa')).toBe('aberto')
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidadeId: 'lote', depois: expect.objectContaining({ quantidade: 2, filtros: { selecionados: 4 } }) }))
    const tooMany = await bulk({ visao: 'meus', ids: Array.from({ length: 201 }, (_, index) => index.toString(16).padStart(24, '0')), motivo: 'ja_tratei' })
    expect(tooMany.status).toBe(400)
    expect(JSON.stringify(await tooMany.json())).toContain('Selecione até 200 alertas por vez')
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await bulk({ visao: 'meus', ids: ['a2aaaaaaaaaaaaaaaaaaaaaa'], motivo: 'ja_tratei' })).status).toBe(403)
  })

  it('sem a permissão → 403 (Vendedor); sem Tipo → 400; "Outro" exige o detalhe; slug sem acesso → 404', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['vendedor']))
    expect((await bulk({ visao: 'meus', tipo: 'atividade_vencida', motivo: 'ja_tratei' })).status).toBe(403)
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente'], [IDS.branch1]))
    const noType = await bulk({ visao: 'equipe', motivo: 'ja_tratei' })
    expect(noType.status).toBe(400)
    expect(JSON.stringify(await noType.json())).toContain('Escolha o tipo de alerta')
    expect(JSON.stringify(await (await bulk({ visao: 'equipe', tipo: 'atividade_vencida', motivo: 'outro' })).json())).toContain('Conte o motivo')
    expect(mocks.rows.every((row) => row.status === 'aberto')).toBe(true)
    mocks.requireCompany.mockRejectedValue(new AuthorizationError(404))
    expect((await bulk({ visao: 'equipe', tipo: 'atividade_vencida', motivo: 'ja_tratei' })).status).toBe(404)
  })
})


describe('Configurações › Alertas (#166)', () => {
  const settingsReq = (payload?: unknown) => new NextRequest('http://x/api/acme/settings/alerts', payload ? { method: 'PUT', body: JSON.stringify(payload) } : undefined)
  const input = (overrides: Record<string, { ligado: boolean; prazo: number }> = {}) => ({
    tipos: {
      atividade_vencida: { ligado: true, prazo: 0 },
      lead_sem_responsavel: { ligado: true, prazo: 2 },
      proposta_sem_resposta: { ligado: true, prazo: 2 },
      lead_parado: { ligado: false, prazo: 7 },
      visita_atrasada: { ligado: true, prazo: 7 },
      sem_proxima_acao: { ligado: true, prazo: 1 },
      ...overrides,
    },
  })

  it('sem configuração salva: tipos que funcionam ligados com o prazo padrão; em desenvolvimento travados; Visita atrasada travada sem Visitas', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    const { tipos } = (await (await SETTINGS(settingsReq(), params)).json()).data
    const byType = Object.fromEntries(tipos.map((item: { tipo: string }) => [item.tipo, item]))
    expect(byType.proposta_sem_resposta).toMatchObject({ ligado: true, prazo: 2, unidadeLabel: 'Prazo (dias úteis)', disponivel: true })
    expect(byType.marketing_falhas).toMatchObject({ ligado: false, prazo: 3, grupo: 'marketing' })
    expect(byType.marketing_credencial).toMatchObject({ ligado: false, prazo: 7 })
    expect(byType.marketing_queda).toMatchObject({ ligado: false, prazo: 15, volume: 30 })
    expect(byType.lead_sem_responsavel).toMatchObject({ prazo: 2, unidadeLabel: 'Prazo (horas)' })
    expect(byType.titulo_vencido).toMatchObject({ ligado: false, emDesenvolvimento: true, disponivel: false, aviso: 'Depende da consulta dos títulos dos clientes.' })
    expect(byType.equipe_em_campo).toMatchObject({ semPrazoProprio: 'O prazo é o da tela de origem.' })
    expect(byType.visita_atrasada).toMatchObject({ disponivel: false, aviso: 'Ligue as Visitas em Configurações › Carteira para usar este alerta.' })
  })

  it('alterar exige a permissão (Diretoria só vê: 403); limites com "Máximo de N"; salvar audita e reavalia', async () => {
    mocks.requireCompany.mockResolvedValue(companyCtx(['diretoria']))
    expect((await SAVE_SETTINGS(settingsReq(input()), params)).status).toBe(403)
    mocks.requireCompany.mockResolvedValue(companyCtx(['gerente'], [IDS.branch1]))
    const invalid = await SAVE_SETTINGS(settingsReq(input({ proposta_sem_resposta: { ligado: true, prazo: 31 } })), params)
    expect(invalid.status).toBe(400)
    expect(JSON.stringify(await invalid.json())).toContain('Máximo de 30')
    const configured = input()
    const withVolume = (volume: number) => settingsReq({ tipos: { ...configured.tipos, marketing_queda: { ligado: true, prazo: 20, volume } } })
    expect((await SAVE_SETTINGS(withVolume(0), params)).status).toBe(400)
    expect((await SAVE_SETTINGS(withVolume(42), params)).status).toBe(200)
    const saved = await SAVE_SETTINGS(settingsReq(input()), params)
    expect(mocks.settings?.tipos).toMatchObject({ marketing_queda: { ligado: true, prazo: 20, config: 42 } })
    expect(saved.status).toBe(200)
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entidade: 'ConfiguracaoAlertas', depois: expect.objectContaining({ lead_parado: { ligado: false, prazo: 7 } }) }))
    expect(mocks.evaluate).toHaveBeenCalledWith(IDS.companyA)
  })
})
