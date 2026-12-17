import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/integrations/runtime', async () => {
  const { getIntegration } = await import('@nandobfer/integracoes/server')
  return { integrations: { getIntegration } }
})

import type { IntegrationDefinition } from '@nandobfer/integracoes'
import { createTestRuntime } from '@nandobfer/integracoes/testing'
import { cronsServer } from '@nandobfer/integracoes/crons/server'
import { DEFAULT_CRON_JOBS, HEALTH_CHECK_JOB_ID, INTEGRATIONS, type CronJobConfig } from '@/lib/integrations/catalog'
import { getIntegrationConfig } from '@/lib/integrations/config'
import { AI_CRON_JOBS } from '@nandobfer/integracoes/ia'

/** ZC-75: as rotinas do custo e das assinaturas de IA são declaradas por "Provedores de IA" (módulo /ia) e entram depois das do CRM. */
const ALL_JOBS = [...DEFAULT_CRON_JOBS, ...AI_CRON_JOBS.map((declaration) => declaration.job)]

/** Rotinas dos Crons lidas pela central (ZC-71), com a lista salva no documento antigo. */
async function withBuiltInJobs(saved: CronJobConfig[] | undefined): Promise<CronJobConfig[]> {
  createTestRuntime({ integrations: INTEGRATIONS as unknown as IntegrationDefinition[], adapters: [cronsServer({})], configs: saved ? { crons: { integrationId: 'crons', publicValues: { jobs: saved }, secretValues: {} } } : {} })
  return (await getIntegrationConfig('crons')).jobs
}

describe('rotinas internas nos Crons salvos', () => {
  it('sem lista salva, usa as rotinas padrão', async () => {
    expect(await withBuiltInJobs(undefined)).toEqual(ALL_JOBS)
    expect(DEFAULT_CRON_JOBS.some((job) => AI_CRON_JOBS.some((declaration) => declaration.job.id === job.id))).toBe(false)
  })

  it('rotina interna salva que o código não tem mais sai da lista; as HTTP ficam', async () => {
    const http: CronJobConfig = { id: 'minha-rotina', label: 'Minha rotina', kind: 'http', path: '/api/routines/x', schedule: { type: 'daily', time: '08:00' }, enabled: true }
    const removed: CronJobConfig = { id: 'whatsapp-selection-sync', label: 'Rotina removida', kind: 'internal', schedule: { type: 'interval', minutes: 5 }, enabled: true }
    const jobs = await withBuiltInJobs([http, removed, DEFAULT_CRON_JOBS[0]!])
    expect(jobs.some((job) => job.id === 'whatsapp-selection-sync')).toBe(false)
    expect(jobs.some((job) => job.id === 'minha-rotina')).toBe(true)
    expect(DEFAULT_CRON_JOBS.every((job) => jobs.some((item) => item.id === job.id))).toBe(true)
  })

  it('rotina interna nova entra em quem já salvou os Crons, na configuração padrão; as salvas não mudam', async () => {
    const saved: CronJobConfig[] = [
      { id: HEALTH_CHECK_JOB_ID, label: 'Verificação', kind: 'internal', schedule: { type: 'interval', minutes: 10 }, enabled: false },
      { id: 'minha', label: 'HTTP', kind: 'http', path: '/api/routines/x', schedule: { type: 'daily', time: '03:00' }, enabled: true },
    ]
    const jobs = await withBuiltInJobs(saved)
    expect(jobs.slice(0, 2)).toEqual(saved)
    expect(jobs.map((job) => job.id)).toEqual([HEALTH_CHECK_JOB_ID, 'minha', ...ALL_JOBS.filter((job) => job.id !== HEALTH_CHECK_JOB_ID).map((job) => job.id)])
    const byId = new Map(jobs.map((job) => [job.id, job]))
    // A virada de preço só avisa as telas: nasce ligada, à meia-noite.
    expect(byId.get('precos-virada-vigencia')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'daily', time: '00:00' } })
    // Agente Classificador: todo dia às 07:00; só classifica empresas com ele ligado.
    expect(byId.get('classificador-classificar')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'daily', time: '07:00' } })
    // Carteira (issue #88): coberturas logo depois da meia-noite e Devolução ao Bolsão de madrugada, ligadas.
    expect(byId.get('carteira-coberturas')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'daily', time: '00:05' } })
    expect(byId.get('carteira-devolucao-bolsao')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'daily', time: '03:00' } })
    // Importância do cliente (issue #87): todo dia depois do Classificador, ligada.
    expect(byId.get('carteira-importancia')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'daily', time: '06:30' } })
    // Resumo matinal (issue #90): a cada 5 min confere quem está no horário da empresa, ligada.
    expect(byId.get('resumo-matinal')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'interval', minutes: 5 } })
    // Visitas (issue #51): a cada 5 min lembra a visita aberta há 4 h e fecha as de ontem, ligada.
    expect(byId.get('visitas')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'interval', minutes: 5 } })
    // Reserva da conversa da campanha (issue #245): a cada 5 min manda ao Bolsão as reservas vencidas, ligada.
    expect(byId.get('conversa-reserva-vencida')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'interval', minutes: 5 } })
    // Encaminhamento pendente das mensagens recebidas (ZC-90): a cada minuto, ligada.
    expect(byId.get('atendimento-encaminhamento-pendente')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'interval', minutes: 1 } })
    // Central de alertas (#166): a cada 15 min; nasce desligada (liga quem configurou os alertas das empresas).
    expect(byId.get('central-de-alertas')).toMatchObject({ kind: 'internal', enabled: false, schedule: { type: 'interval', minutes: 15 } })
    // Base de conhecimento do Agente Vendedor (issue #285): leitura a cada minuto e limpeza diária às 04:00, ligadas.
    expect(byId.get('agente-vendedor-leitura-documentos')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'interval', minutes: 1 } })
    expect(byId.get('agente-vendedor-limpeza-base')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'daily', time: '04:00' } })
    // Custos de IA (ZC-63; desde a ZC-75 do módulo /ia, com os mesmos ids): PTAX a cada 3 h e uso diário das assinaturas
    // a cada 30 min, ligadas; e a cota do OpenCode Go e do Command Code a cada 5 min (D9).
    expect(byId.get('fx-ptax-daily')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'interval', minutes: 180 } })
    expect(byId.get('ai-subscription-days')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'interval', minutes: 30 } })
    expect(jobs.filter((job) => job.kind === 'internal' && 'minutes' in job.schedule && job.schedule.minutes === 5 && /OpenCode Go|Command Code/.test(job.label))).toHaveLength(2)
  })
})
