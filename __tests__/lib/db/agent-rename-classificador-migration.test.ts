import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { Types } from 'mongoose'

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

import { DONE_MARKER, DONE_WINDOW_MS, NEW, OLD, OLD_MARKERS, RENAMED_FIELDS, renameAgentText, renameFinished, renameId } from '@/lib/db/migrations/agent-rename-classificador'
import { GRANTS_MARKER, PURCHASES_MARKER } from '@/lib/db/migrations/classificador'

/** Partes puras da renomeação do agente (ZC-48); os passos contra o banco estão no teste de integração ao lado. */
describe('renomeação do Agente Classificador (ZC-48)', () => {
  it('troca o prefixo técnico em chaves, ids, rotas e nomes de ferramentas', () => {
    expect(renameId(`${OLD}.opportunities`)).toBe('classificador.opportunities')
    expect(renameId(`${OLD}-weights`)).toBe('classificador-weights')
    expect(renameId(`clientes_${OLD}`)).toBe('clientes_classificador')
    expect(renameId(`/{empresa}/configuracoes/${OLD}/sinais`)).toBe('/{empresa}/configuracoes/classificador/sinais')
    expect(renameId('assistente_conversa')).toBe('assistente_conversa')
  })

  it('troca o nome do agente em todo texto do guia, mantendo a forma e o que não é texto', () => {
    const id = new Types.ObjectId()
    const date = new Date('2026-11-25T00:00:00Z')
    const content = {
      titulo: 'Agente Garimpeiro',
      passos: [{ alvo: `aba-${OLD}`, texto: 'Ligue o Garimpeiro. GARIMPEIRO!', ordem: 1, id, em: date }],
    }
    expect(renameAgentText(content)).toEqual({
      titulo: 'Agente Classificador',
      passos: [{ alvo: 'aba-classificador', texto: 'Ligue o Classificador. CLASSIFICADOR!', ordem: 1, id, em: date }],
    })
    expect(renameAgentText(null)).toBeNull()
  })

  it('renomeia os marcadores das migrações do agente para os da migração atual', () => {
    expect(OLD_MARKERS).toEqual([
      [`${OLD}:grants`, GRANTS_MARKER],
      [`${OLD}:compras-crm`, PURCHASES_MARKER],
    ])
    expect(GRANTS_MARKER).toBe(`${NEW}:grants`)
  })

  it('cobre os campos de clientes, destinatários, campanhas e públicos prontos', () => {
    expect(RENAMED_FIELDS.map(([collection, field]) => [collection, renameId(field)])).toEqual([
      ['clients', 'classificador'],
      ['campaign_recipients', 'classificador'],
      ['campaigns', 'segmento.filtros.classificador'],
      ['audience_presets', 'filtros.classificador'],
    ])
  })

  it('só deixa de rodar com o marcador de conclusão e depois da janela do deploy', async () => {
    const now = new Date('2026-11-26T12:00:00Z')
    const dbWith = (marker: { em: Date } | null) => {
      const findOne = vi.fn(async (filter: { _id: string }) => (filter._id === DONE_MARKER ? marker : null))
      return { collection: () => ({ findOne }) } as unknown as Parameters<typeof renameFinished>[0]
    }
    expect(DONE_MARKER).toBe('classificador:renomeado')
    expect(await renameFinished(dbWith(null), now)).toBe(false)
    expect(await renameFinished(dbWith({ em: new Date(now.getTime() - DONE_WINDOW_MS + 60_000) }), now)).toBe(false)
    expect(await renameFinished(dbWith({ em: new Date(now.getTime() - DONE_WINDOW_MS) }), now)).toBe(true)
  })

  it('roda antes da migração do agente (a concessão única lê o marcador já renomeado)', () => {
    const registry = readFileSync(join(process.cwd(), 'src/lib/db/migrations/registry.ts'), 'utf8')
    const order = registry.slice(registry.indexOf('registerMigrations('))
    expect(order.indexOf('agentRenameClassificadorMigration')).toBeGreaterThan(-1)
    expect(order.indexOf('agentRenameClassificadorMigration')).toBeLessThan(order.indexOf('    classificadorMigration'))
  })
})
