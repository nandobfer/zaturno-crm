import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * Convenção das rotas de empresa: todo handler exportado em `src/app/api/[slug]/**` precisa ser
 * criado por `withCompanyRoute` (autenticação → acesso à empresa 404 → permissão 403 → escopos).
 * E todo modelo de negócio indexa `companyId` como prefixo.
 */

const ROOT = join(process.cwd(), 'src/app/api/[slug]')
const METHOD = /export\s+(?:const|async\s+function|function)\s+(GET|POST|PUT|PATCH|DELETE)\b([^\n]*)/g

function routes(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? routes(path) : name === 'route.ts' ? [path] : []
  })
}

describe('rotas de empresa', () => {
  const files = routes(ROOT)

  it('existem rotas de empresa', () => {
    expect(files.length).toBeGreaterThan(10)
  })

  it('todo handler exportado usa withCompanyRoute', () => {
    const offenders: string[] = []
    for (const file of files) {
      const source = readFileSync(file, 'utf8')
      for (const match of source.matchAll(METHOD)) {
        if (!/=\s*withCompanyRoute\b/.test(match[2] ?? '')) offenders.push(`${relative(process.cwd(), file)} → ${match[1]}`)
      }
    }
    expect(offenders).toEqual([])
  })
})

describe('índices dos modelos de negócio', () => {
  const MODELS = join(process.cwd(), 'src/lib/db/models')
  /**
   * Coleções globais (sem `companyId`). O Aprender é global por desenho: o recorte por empresa é a lista
   * `empresas` de cada curso, avaliada em `canSeeCourse`, e não um filtro de coleção.
   *
   * O token pessoal do MCP (ZC-19) é global e pessoal: pertence à pessoa (que escolhe empresas pelo vínculo
   * de cada uma), não a uma empresa, e é procurado pelo hash antes de saber empresa alguma.
   *
   * As conversas do Agente Assistente (ZC-20) também são pessoais (a pessoa troca de empresa pela URL e a lista é
   * dela); `companyId` é só a empresa aberta quando a conversa começou. MCPs externos e skills são catálogo global.
   *
   * O histórico de preços da Meta (ZC-45, `whatsapp_pricing_entries`) é global da integração: vale para todas as
   * empresas e é indexado por `item + vigenteDesde`, sem recorte por empresa.
   */
  const GLOBAL = new Set(['AuditLog.ts', 'Company.ts', 'User.ts', 'Role.ts', 'RoleHierarchy.ts', 'Integration.ts', 'IntegrationLog.ts', 'IntegrationStatus.ts', 'CronJobState.ts', 'LearningCategory.ts', 'LearningCourse.ts', 'LearningLesson.ts', 'LearningProgress.ts', 'PersonalApiToken.ts', 'Assistant.ts', 'WhatsAppPricingEntry.ts'])
  /**
   * Exceções justificadas: o inbound procura o número ANTES de saber a empresa (research R9); o
   * evento `template.status` procura o dono do template (o id da Meta é único) antes de saber a empresa;
   * a API de entrada procura o token pelo hash antes de saber a empresa; o último acesso
   * é lido por usuário em todas as empresas dele (tela de seleção de empresa); o consumo de IA
   * (`ai_usage_logs`) é global por uso (`feature`, sem empresa em chamadas de teste) e por chave de API
   * do provedor (`provider + apiKeyId`, filtro da aba Consumo da integração global), o consumo do
   * storage (`storage_usage_logs`) é global do bucket (`resource`), e o índice de expiração (TTL)
   * precisa ser um campo único `createdAt`; a limpeza das explicações do Classificador também é TTL
   * (campo único `criadaEm`); a rotina diária do Classificador e o interruptor global procuram as empresas
   * ligadas antes de saber a empresa (`{ ativo: true }`). No WhatsApp (ZC-4): o webhook procura o
   * número pelo `phoneNumberId` e os eventos de conta/template/programação procuram a WABA antes de
   * saber a empresa; a cota de 24 h é da WABA compartilhada entre empresas; o motor de disparo
   * procura as campanhas vencidas por `status` sem empresa; e a expiração das tentativas de envio é
   * TTL de campo único (`purgeAt`). No MCP (ZC-19), o registro de chamadas é diagnóstico por token (índice
   * `tokenId + em`) e a retenção é TTL de campo único (`em`); o recorte por empresa é só um filtro adicional.
   * Na cobrança (ZC-23), o webhook do gateway procura a assinatura (`gateway + subscriptionId`, único), o pagamento
   * (`gateway + paymentId`, único), o evento (`gateway + eventId`, único) e a intenção/assinatura pelo `checkoutId` ANTES
   * de saber a empresa; a rotina `pagamentos` varre os cancelamentos agendados (`cancelamentoAgendadoPara`) e os acessos
   * vencidos (`acessoAte`) de todas as empresas; o registro de eventos é global da integração (`recebidoEm`, com TTL).
   * No custo do WhatsApp (ZC-45), a franquia grátis de serviço é da Meta por número de telefone, em todas as empresas
   * que usam o número, então esse índice começa por `phoneNumberId` (documentado em `aicontext/modules/whatsapp.md`).
   * No log do Simulador do Agente Atendente (ZC-70), a expiração é TTL de campo único (`purgeAt`), como nas tentativas de envio.
   * No WhatsApp Web (ZC-47), o nome da instância no servidor da Evolution (`evolutionName`) é único no servidor inteiro;
   * a idempotência do webhook é TTL de campo único (`receivedAt`); e o tick do agendador procura as sincronizações de
   * histórico pendentes por `status` em todas as empresas. No Agente Garimpeiro (ZC-50), o ciclo e a fila procuram as
   * empresas com o agente ligado (`{ ativo }`) e as execuções por `status` ANTES de saber a empresa.
   * No Cadastro incorporado do WhatsApp (ZC-81), a conexão pendente à espera do PIN de duas etapas expira pelo TTL de
   * campo único (`expiraEm`); a consulta da sessão sempre filtra por `companyId` e `userId`.
   * No Marketing (ZC-93), a rotina de prazos procura o que venceu em todas as empresas: autorizações (`estado + validaAte`),
   * comprovantes (`encerramento.venceEm`), evidências e interações (`venceEm`). Nas conversões (ZC-95), ela apaga as ocorrências e tentativas vencidas (`venceEm`) e a data do marco nos compromissos (`marketing.validoEm`), e a
   * rotina `marketing-conversoes` procura os fatos e processamentos pendentes (`marketing.proximaEm`) em todas as empresas.
   * Nos formulários da Meta (ZC-96), o webhook procura a página (`pageId`) antes de saber a empresa, a fila procura o que está
   * na hora (`proximaEm`), a limpeza procura o vencido (`expiraEm`, `apagarEm`) e a autorização pendente expira por TTL (`expiraEm`).
   * Nos sites (ZC-94), o identificador público da instalação é único no sistema (`publicId`; a rota sempre filtra também
   * por `companyId`); a rotina procura os envios parados (`estado + proximaEm`) e as pendências vencidas (`dadosVencemEm`)
   * em todas as empresas; envios, manifestações, origens em travessia (`expiraEm`) e contadores de frequência (`janela`) expiram por TTL de campo único.
   * No Google Ads (ZC-98), o retorno do Google procura a autorização pendente pelo `hash` do código de uso único ANTES de saber
   * a empresa, e ela expira pelo TTL de campo único (`expiraEm`); a rotina `marketing-google-ads` procura os lotes a acompanhar
   * (`estado + proximaEm`) e a de prazos apaga os vencidos (`venceEm`) em todas as empresas.
   * Na Meta Ads — WhatsApp (ZC-100), a rotina de prazos apaga as comprovações vencidas (`venceEm`) e os registros de chamada
   * em curso expiram por TTL (`ate`).
   */
  const ALLOWED = new Set(['MarketingGoogleOAuthState.ts: índice começa por hash', 'MarketingGoogleOAuthState.ts: índice começa por expiraEm', 'MarketingGoogleRequest.ts: índice começa por estado', 'MarketingGoogleRequest.ts: índice começa por venceEm', 'Campaign.ts: índice começa por status', 'WhatsAppNumber.ts: índice começa por phoneNumberId', 'WhatsAppNumber.ts: índice começa por wabaId', 'WhatsAppSendAttempt.ts: índice começa por wabaId', 'WhatsAppSendAttempt.ts: índice começa por purgeAt', 'SalesAgentSimulationLog.ts: índice começa por purgeAt', 'WhatsAppSentMessage.ts: índice começa por phoneNumberId', 'CompanyAccess.ts: índice começa por userId', 'Contact.ts: índice começa por celular', 'CompanyApiToken.ts: índice começa por hash', 'CompanyApiToken.ts: índice começa por companyIds', 'AiUsageLog.ts: índice começa por feature', 'AiUsageLog.ts: índice começa por createdAt', 'AiUsageLog.ts: índice começa por provider', 'StorageUsageLog.ts: índice começa por resource', 'StorageUsageLog.ts: índice começa por createdAt', 'ClassificadorExplanation.ts: índice começa por criadaEm', 'ClassificadorSettings.ts: índice começa por ativo', 'McpCallLog.ts: índice começa por em', 'McpCallLog.ts: índice começa por tokenId', 'BillingSubscription.ts: índice começa por gateway', 'BillingSubscription.ts: índice começa por checkoutId', 'BillingSubscription.ts: índice começa por cancelamentoAgendadoPara', 'BillingSubscription.ts: índice começa por acessoAte', 'BillingCheckoutIntent.ts: índice começa por checkoutId', 'BillingPayment.ts: índice começa por gateway', 'BillingEvent.ts: índice começa por gateway', 'BillingEvent.ts: índice começa por recebidoEm', 'WhatsAppWebInstance.ts: índice começa por evolutionName', 'WhatsAppWebInstance.ts: índice começa por receivedAt', 'WhatsAppWebInstance.ts: índice começa por status', 'GarimpeiroRun.ts: índice começa por status', 'GarimpeiroSettings.ts: índice começa por ativo', 'WhatsAppEmbeddedSignupSession.ts: índice começa por expiraEm', 'MarketingConsent.ts: índice começa por estado', 'MarketingConsent.ts: índice começa por "encerramento.venceEm"', 'MarketingEvidence.ts: índice começa por venceEm', 'MarketingInteraction.ts: índice começa por venceEm', 'MarketingConversion.ts: índice começa por venceEm', 'MarketingConversionAttempt.ts: índice começa por venceEm', 'MarketingConversionEvidence.ts: índice começa por venceEm', 'MarketingConversionDelivery.ts: índice começa por "marketing.proximaEm"', 'LeadEvent.ts: índice começa por "marketing.proximaEm"', 'Appointment.ts: índice começa por "marketing.proximaEm"', 'Appointment.ts: índice começa por "marketing.validoEm"', 'MarketingSite.ts: índice começa por publicId', 'MarketingSubmission.ts: índice começa por estado', 'MarketingSubmission.ts: índice começa por dadosVencemEm', 'MarketingSubmission.ts: índice começa por expiraEm', 'MarketingWebManifestation.ts: índice começa por expiraEm', 'MarketingTransfer.ts: índice começa por expiraEm', 'MarketingRateBucket.ts: índice começa por janela', 'MarketingMetaDeparture.ts: índice começa por ate', 'MarketingMetaPage.ts: índice começa por pageId', 'MarketingMetaReceipt.ts: índice começa por proximaEm', 'MarketingMetaReceipt.ts: índice começa por expiraEm', 'MarketingMetaReceipt.ts: índice começa por apagarEm', 'MarketingMetaSession.ts: índice começa por expiraEm', 'MarketingWhatsAppReference.ts: índice começa por estado', 'MarketingWhatsAppReference.ts: índice começa por descarteEm'])

  // Na Meta Ads (ZC-99), a rotina de conversões encontra auditorias ainda não copiadas e fatos de
  // formulários pendentes em todas as empresas; a rotina de prazos remove os sinais web vencidos.
  ALLOWED.add('MarketingActivationAudit.ts: índice começa por copiadaEm')
  ALLOWED.add('MarketingSubmission.ts: índice começa por "marketing.proximaEm"')
  ALLOWED.add('MarketingWebConversionEvidence.ts: índice começa por venceEm')

  it('todo índice composto de coleção de empresa começa por companyId', () => {
    const offenders: string[] = []
    for (const name of readdirSync(MODELS).filter((file) => file.endsWith('.ts') && !GLOBAL.has(file))) {
      const source = readFileSync(join(MODELS, name), 'utf8')
      if (!source.includes('companyId')) continue
      for (const match of source.matchAll(/\.index\(\s*\{\s*([a-zA-Z_."]+)\s*:/g)) {
        const finding = `${name}: índice começa por ${match[1]}`
        if (match[1] !== 'companyId' && !ALLOWED.has(finding)) offenders.push(finding)
      }
    }
    expect(offenders).toEqual([])
  })
})
