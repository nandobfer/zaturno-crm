import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { Types } from 'mongoose'
import { GOOGLE_PROCESSING } from '@/features/marketing/google-ads/constants'
import { buildEvent, buildIngestBody, hashPhone, transactionIdOf } from '@/features/marketing/google-ads/payload'
import { CONTRACT_VERSION } from '@/features/marketing/conversions/destination-contract'
import { MarketingConversion } from '@/lib/db/models/MarketingConversion'
import { MarketingConversionDelivery } from '@/lib/db/models/MarketingConversionDelivery'
import { parseRejection, readStatus, rejectionReason } from '@/features/marketing/google-ads/reasons'
import { chooseSignals, periodAt, resolveOrigin, type AuthorizedVisit, type SignalInput } from '@/features/marketing/google-ads/resolve'
import { failure } from '@/features/marketing/google-ads/services/outcomes'
import { quotaDay } from '@/features/marketing/google-ads/services/quota'

const DAY = 86_400_000
const NOW = new Date('2026-12-20T12:00:00.000Z')
const ago = (days: number) => new Date(NOW.getTime() - days * DAY)
const siteId = new Types.ObjectId()
const formId = new Types.ObjectId()

const period = (extra: Record<string, unknown> = {}) => ({
  eventoId: new Types.ObjectId(), origem: { tipo: 'sites' as const, siteId: null, formId: null }, conexaoId: new Types.ObjectId(), contaId: '1', loginId: '1', acaoId: '9', ecl: false,
  configuracao: 1, modo: 'transmissao' as const, ativo: true, inicio: ago(30), fim: null as Date | null, ...extra,
})
const active = (extra: Record<string, unknown> = {}) => {
  const periodo = period(extra)
  return { mapping: { _id: new Types.ObjectId(), vigencias: [periodo] }, periodo }
}
const visit = (extra: Partial<AuthorizedVisit> = {}): AuthorizedVisit => ({ siteId: String(siteId), formId: String(formId), em: ago(2), cliques: { gclid: 'clique' }, ...extra })

describe('vigência e origem do vínculo', () => {
  it('vale a configuração do instante do fato, com fim exclusivo', () => {
    const mapping = { vigencias: [period({ configuracao: 1, inicio: ago(10), fim: ago(5) }), period({ configuracao: 2, inicio: ago(5) })] }
    expect(periodAt(mapping, ago(11))).toBeNull()
    expect(periodAt(mapping, ago(7))?.configuracao).toBe(1)
    expect(periodAt(mapping, ago(5))?.configuracao).toBe(2)
  })

  it('a origem mais específica vence; contas diferentes nunca recebem as duas', () => {
    const general = active()
    const form = active({ origem: { tipo: 'formulario', siteId, formId }, contaId: '2' })
    expect(resolveOrigin([general, form], [visit()])).toEqual({ tipo: 'vinculos', itens: [form] })
    expect(resolveOrigin([general, form], [visit(), visit({ formId: null })])).toEqual({ tipo: 'impedido', impedimento: 'origem_ambigua' })
    expect(resolveOrigin([form], [visit({ formId: 'outro' })])).toEqual({ tipo: 'impedido', impedimento: 'origem_fora_do_vinculo' })
    expect(resolveOrigin([general], [])).toEqual({ tipo: 'impedido', impedimento: 'origem_fora_do_vinculo' })
  })
})

describe('escolha do sinal', () => {
  const choose = (extra: Partial<SignalInput> = {}) => chooseSignals({ periodo: period(), visits: [visit()], janelaDias: 30, umaPorClique: false, temTelefone: true, ocorridaEm: NOW, now: NOW, ...extra })

  it('permite gravar na conversão e na entrega o bloqueio por falta de sinais', async () => {
    const result = choose({ visits: [visit({ cliques: {} })] })
    if (result.tipo !== 'impedido') throw new Error('Esperava um impedimento')
    const dados = { impedimentos: [result.impedimento] }
    await new MarketingConversion(dados).validate(['impedimentos'])
    await new MarketingConversionDelivery(dados).validate(['impedimentos'])
  })

  it('usa o clique mais recente anterior ao fato e ignora o posterior', () => {
    const visits = [visit({ em: ago(9), cliques: { gclid: 'antigo' } }), visit({ em: ago(2), cliques: { gclid: 'recente' } }), visit({ em: ago(-1), cliques: { gclid: 'depois' } })]
    expect(choose({ visits })).toEqual({ tipo: 'pronto', clique: { gclid: 'recente' }, comContato: false })
  })

  it('o prazo de importação conta até o envio: marco na janela e tentativa vencida não sai, com clique ou só com o contato', () => {
    const ocorridaEm = ago(60)
    const late = (dias: number, extra: Partial<SignalInput> = {}) => choose({ visits: [visit({ em: ago(dias) })], ocorridaEm, ...extra })
    expect(late(80)).toMatchObject({ tipo: 'pronto' })
    expect(late(89, { janelaDias: 20 })).toEqual({ tipo: 'impedido', impedimento: 'clique_fora_da_janela' })
    expect(late(90, { janelaDias: 90 })).toEqual({ tipo: 'impedido', impedimento: 'clique_fora_da_janela' })
    const ecl = { periodo: period({ ecl: true }) }
    expect(late(62, { ...ecl, visits: [visit({ em: ago(62), cliques: {} })] })).toMatchObject({ clique: null, comContato: true })
    expect(late(64, { ...ecl, visits: [visit({ em: ago(64), cliques: {} })] })).toEqual({ tipo: 'impedido', impedimento: 'clique_fora_da_janela' })
    expect(late(70, ecl)).toMatchObject({ clique: { gclid: 'clique' }, comContato: false })
  })

  it('o contato só acompanha com conversões otimizadas e nunca junto de gbraid ou wbraid', () => {
    const periodo = period({ ecl: true })
    expect(choose({ periodo })).toMatchObject({ clique: { gclid: 'clique' }, comContato: true })
    expect(choose({ periodo, visits: [visit({ cliques: { gbraid: 'b' } })] })).toMatchObject({ clique: { gbraid: 'b' }, comContato: false })
    expect(choose({ periodo, visits: [visit({ cliques: {} })] })).toMatchObject({ clique: null, comContato: true })
    expect(choose({ visits: [visit({ cliques: {} })] })).toEqual({ tipo: 'impedido', impedimento: 'sinais_insuficientes' })
  })

  it('espera o clique recente e recusa o vencido ou incompatível com a contagem', () => {
    const em = new Date(NOW.getTime() - 60_000)
    expect(choose({ visits: [visit({ em })] })).toEqual({ tipo: 'aguardar', ate: new Date(em.getTime() + GOOGLE_PROCESSING.esperaCliqueMs) })
    expect(choose({ visits: [visit({ em: ago(30) })] })).toEqual({ tipo: 'impedido', impedimento: 'clique_fora_da_janela' })
    expect(choose({ umaPorClique: true, visits: [visit({ cliques: { wbraid: 'w' } })] })).toEqual({ tipo: 'impedido', impedimento: 'contagem_incompativel' })
  })
})

describe('dados enviados', () => {
  it.each([
    ['submissao_site', null, 'WEB'],
    ['venda', 'whatsapp', 'MESSAGE'],
    ['venda', null, 'OTHER'],
    ['venda', 'loja', 'OTHER'],
  ] as const)('identifica a origem de %s com canal %s sem confundir com o registro no CRM', (acontecimento, canalConversao, expected) => {
    const destino = { canal: 'google_ads', conexaoId: 'c', contaId: '1', acaoId: '9' }
    const event = buildEvent({
      versaoContrato: CONTRACT_VERSION, destino,
      identidade: { companyId: 'empresa', leadId: 'lead', ocorrenciaId: 'fato', revisao: 1 },
      evento: { acontecimento, definicoes: [], referencia: null },
      momento: { ocorridaEm: NOW, fuso: 'America/Sao_Paulo' },
      origem: { interacaoId: null, caminhoRegistro: 'atendimento', canalConversao },
      valor: null, ajuste: { tipo: 'nenhum', revisaoAnterior: null },
    }, destino, { clique: { gclid: 'clique' }, telefoneHash: null })
    expect(event.eventSource).toBe(expected)
  })

  it('a identidade é estável, opaca e diferente por ação', () => {
    const id = transactionIdOf('ocorrencia', { contaId: '1', acaoId: '9' })
    expect(transactionIdOf('ocorrencia', { contaId: '1', acaoId: '9' })).toBe(id)
    expect(transactionIdOf('ocorrencia', { contaId: '1', acaoId: '8' })).not.toBe(id)
    expect(id).not.toContain('ocorrencia')
  })

  it('o telefone vai em SHA-256 do E.164 com +, e o fixo sem o 9 que o cadastro insere', () => {
    const sha = (value: string) => createHash('sha256').update(value).digest('hex')
    expect(hashPhone('5541999990000', true)).toBe(sha('+5541999990000'))
    expect(hashPhone('5545933221100', false)).toBe(sha('+554533221100'))
  })

  it('separa a conta de acesso da dona da ação', () => {
    expect(buildIngestBody({ loginId: '7', contaId: '1', acaoId: '9' }, [], true)).toEqual({
      destinations: [{ loginAccount: { accountType: 'GOOGLE_ADS', accountId: '7' }, operatingAccount: { accountType: 'GOOGLE_ADS', accountId: '1' }, productDestinationId: '9' }],
      events: [], encoding: 'HEX', validateOnly: true,
    })
  })
})

describe('respostas do Google', () => {
  it('lote parcial: cada posição recebe o próprio resultado', () => {
    const result = readStatus({ requestStatus: 'PARTIAL_SUCCESS', errorInfo: { errorCounts: [{ reason: 'PROCESSING_ERROR_REASON_EXPIRED_CLICK', recordIndices: [1] }, { reason: 'PROCESSING_ERROR_REASON_DUPLICATE_TRANSACTION_ID', recordIndices: [2] }] } }, [0, 1, 2])!
    expect([0, 1, 2].map((index) => [result.get(index)!.tipo, result.get(index)!.motivo])).toEqual([['processado', null], ['falha', 'clique_vencido'], ['processado', 'duplicada']])
  })

  it('erro sem posição num lote parcial é incerto, nunca positivo; em andamento não conclui', () => {
    expect(readStatus({ requestStatus: 'PARTIAL_SUCCESS', errorInfo: { errorCounts: [{ reason: 'INTERNAL_ERROR' }] } }, [0])!.get(0)).toMatchObject({ tipo: 'incerto', motivo: 'sem_confirmacao' })
    expect(readStatus({ requestStatus: 'PROCESSING' }, [0])).toBeNull()
    expect(readStatus(undefined, [0])).toBeNull()
  })

  it('lê a posição culpada sem guardar o texto do Google', () => {
    const rejection = parseRejection(400, { error: { status: 'INVALID_ARGUMENT', message: 'telefone 41999990000', details: [{ fieldViolations: [{ field: 'events[3].event_timestamp' }, { field: 'events.4.consent' }] }] } })
    expect(rejection.posicoes).toEqual([3, 4])
    expect(JSON.stringify(rejection)).not.toContain('41999990000')
    expect(rejectionReason(rejection)).toBe('dados_recusados')
    expect(rejectionReason(parseRejection(403, null))).toBe('acesso_negado')
    expect(rejectionReason(parseRejection(429, null))).toBe('limite_minuto')
  })
})

describe('repetição e cota', () => {
  const delivery = (falhas: number, modo = 'transmissao') => ({ modo, google: { falhas } }) as Parameters<typeof failure>[0]

  it('instabilidade repete até o limite; resultado incerto e validação nunca repetem sozinhos', () => {
    expect(failure(delivery(0), 'instabilidade', NOW)).toMatchObject({ situacao: 'aguardando', google: { falhas: 1 } })
    expect(failure(delivery(GOOGLE_PROCESSING.maxFalhas - 1), 'instabilidade', NOW)).toMatchObject({ situacao: 'falha' })
    for (const result of [failure(delivery(0), 'sem_confirmacao', NOW), failure(delivery(0, 'validacao_externa'), 'instabilidade', NOW)]) expect(result.proximaEm).toBeUndefined()
    expect(failure(delivery(0), 'sem_confirmacao', NOW).situacao).toBe('incerto')
  })

  it('a cota diária vira à meia-noite do Pacífico', () => {
    expect(quotaDay(new Date('2026-12-20T07:30:00.000Z'))).toEqual({ dia: '2026-12-19', renovaEm: new Date('2026-12-20T08:00:00.000Z') })
  })
})
