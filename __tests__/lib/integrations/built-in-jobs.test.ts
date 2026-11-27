import { describe, expect, it } from 'vitest'
import { DEFAULT_CRON_JOBS, HEALTH_CHECK_JOB_ID, type CronJobConfig } from '@/lib/integrations/catalog'
import { withBuiltInJobs } from '@/lib/integrations/config'

describe('rotinas internas nos Crons salvos', () => {
  it('sem lista salva, usa as rotinas padrão', () => {
    expect(withBuiltInJobs(undefined)).toBe(DEFAULT_CRON_JOBS)
  })

  it('rotina interna nova entra em quem já salvou os Crons, na configuração padrão; as salvas não mudam', () => {
    const saved: CronJobConfig[] = [
      { id: HEALTH_CHECK_JOB_ID, label: 'Verificação', kind: 'internal', schedule: { type: 'interval', minutes: 10 }, enabled: false },
      { id: 'minha', label: 'HTTP', kind: 'http', path: '/api/routines/x', schedule: { type: 'daily', time: '03:00' }, enabled: true },
    ]
    const jobs = withBuiltInJobs(saved)
    expect(jobs.slice(0, 2)).toEqual(saved)
    expect(jobs.map((job) => job.id)).toEqual([HEALTH_CHECK_JOB_ID, 'minha', ...DEFAULT_CRON_JOBS.filter((job) => job.id !== HEALTH_CHECK_JOB_ID).map((job) => job.id)])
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
    // Central de alertas (#166): a cada 15 min; nasce desligada (liga quem configurou os alertas das empresas).
    expect(byId.get('central-de-alertas')).toMatchObject({ kind: 'internal', enabled: false, schedule: { type: 'interval', minutes: 15 } })
    // Base de conhecimento do Agente Vendedor (issue #285): leitura a cada minuto e limpeza diária às 04:00, ligadas.
    expect(byId.get('agente-vendedor-leitura-documentos')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'interval', minutes: 1 } })
    expect(byId.get('agente-vendedor-limpeza-base')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'daily', time: '04:00' } })
    // Custos de IA (ZC-63): PTAX a cada 3 h e uso diário das assinaturas a cada 30 min, ligadas.
    expect(byId.get('fx-ptax-daily')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'interval', minutes: 180 } })
    expect(byId.get('ai-subscription-days')).toMatchObject({ kind: 'internal', enabled: true, schedule: { type: 'interval', minutes: 30 } })
  })
})
