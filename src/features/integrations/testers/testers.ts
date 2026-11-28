import { verifyConnection } from "@/lib/email/mailer"
import { checkBucket } from "@/lib/storage/s3"
import { getIntegrationConfig, getInternalBaseUrl } from "@/lib/integrations/config"
import type { IntegrationId, ModuleIntegrationId } from "@/lib/integrations/catalog"
import { describeSchedule } from "@/lib/integrations/schedule"
import { SCHEDULER_MODE_LABELS, schedulerMode } from "@/lib/integrations/platform"
import { CronJobState } from "@/lib/db/models/CronJobState"
import { dbConnect } from "@/lib/db"
import { getRawPusherServer } from "@/lib/pusher/server"
import { PUBLIC_API_SPEC_PATH } from "@/lib/public-api/paths"
import { lookupCep } from "@/lib/cep"
import { AI_TESTERS } from "@/features/ai/server/testers"
import { testMeta } from "@/features/whatsapp/meta/tester"
import { testEvolution } from "@/features/whatsapp/evolution/server/tester"
import { describeFetchError, fail, stepSignal, type IntegrationTester } from "./types"

// ---------------------------------------------------------------------------
// Pusher: GET /channels
// ---------------------------------------------------------------------------

const testPusher: IntegrationTester = async ({ emit }) => {
    const pusherConfig = await getIntegrationConfig("pusher")
    const target = pusherConfig.mode === "host" ? `host próprio ${pusherConfig.url ?? ""}`.trim() : `cluster ${pusherConfig.cluster}`
    emit("step", `Autenticando na API REST do Pusher (GET /channels, ${target})`)
    let client: Awaited<ReturnType<typeof getRawPusherServer>>
    try {
        client = await getRawPusherServer()
    } catch (error) {
        fail(describeFetchError(error))
    }
    const res = await client.get({ path: "/channels" }).catch((error: unknown) => fail(`Pusher recusou: ${describeFetchError(error)}`))
    if (!res.ok) fail(`Pusher respondeu HTTP ${res.status}`)
    const body = (await res.json().catch(() => ({}))) as { channels?: Record<string, unknown> }
    const count = Object.keys(body.channels ?? {}).length
    emit("success", `Pusher respondeu HTTP ${res.status}; ${count} canal(is) ocupado(s)`)
    return "Credenciais do Pusher válidas"
}

// ---------------------------------------------------------------------------
// SMTP: transporter.verify()
// ---------------------------------------------------------------------------

const testSmtp: IntegrationTester = async ({ emit }) => {
    const config = await getIntegrationConfig("smtp")
    if (!config.host) fail("Host SMTP não configurado (envios estão em modo simulado)")
    emit("step", `Conectando em ${config.host}:${config.port}${config.port === 465 ? " (TLS)" : ""}`)
    try {
        await verifyConnection()
    } catch (error) {
        fail(`Servidor SMTP recusou: ${describeFetchError(error)}`)
    }
    emit("success", "Servidor SMTP aceitou a conexão e a autenticação")
    return "SMTP pronto para enviar e-mails"
}

// ---------------------------------------------------------------------------
// Storage S3: HeadBucket
// ---------------------------------------------------------------------------

const testStorage: IntegrationTester = async ({ emit }) => {
    const config = await getIntegrationConfig("storage_s3")
    if (!config.endpoint || !config.accessKey || !config.secretKey) fail("Endpoint ou credenciais do Storage não configurados")
    emit("step", `Verificando o bucket "${config.bucket}" em ${config.endpoint}`)
    try {
        await checkBucket()
    } catch (error) {
        fail(`Bucket inacessível: ${describeFetchError(error)}`)
    }
    emit("success", `Bucket "${config.bucket}" acessível`)
    return "Storage S3 acessível"
}

// ---------------------------------------------------------------------------
// API do CRM: especificação pública
// ---------------------------------------------------------------------------

const testCrmApi: IntegrationTester = async ({ emit, signal }) => {
    const url = `${await getInternalBaseUrl()}${PUBLIC_API_SPEC_PATH}`
    emit("step", `GET ${url}`)
    let res: Response
    try {
        res = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store", signal: stepSignal(signal, 20_000) })
    } catch (error) {
        fail(`Não foi possível chamar a própria API: ${describeFetchError(error)}`)
    }
    if (!res.ok) fail(`A especificação respondeu HTTP ${res.status}`)
    const spec = (await res.json().catch(() => null)) as { openapi?: string; paths?: Record<string, unknown> } | null
    if (!spec?.openapi?.startsWith("3.")) fail("A resposta não é uma especificação OpenAPI 3.x")
    emit("success", `Especificação OpenAPI ${spec.openapi} com ${Object.keys(spec.paths ?? {}).length} caminho(s)`)
    return "API do CRM documentada"
}

// ---------------------------------------------------------------------------
// Crons: segredo + estado do agendador
// ---------------------------------------------------------------------------

const testCrons: IntegrationTester = async ({ emit }) => {
    const config = await getIntegrationConfig("crons")
    if (!config.cronSecret) fail("Cron secret não configurado: as rotas /api/routines/* recusarão toda chamada")
    emit("success", "Cron secret configurado")

    const mode = schedulerMode()
    emit("info", `Disparo: ${SCHEDULER_MODE_LABELS[mode]}`)
    if (mode === "vercel-cron" && !process.env.CRON_SECRET?.trim()) {
        fail("Defina CRON_SECRET nas variáveis da Vercel: sem ele o Vercel Cron não autentica o tick")
    }

    if (!config.schedulerEnabled) {
        emit("warn", "Agendador desligado: nenhuma rotina será disparada")
    } else {
        emit("success", "Agendador ativo")
    }

    await dbConnect()
    const states = await CronJobState.find({}).lean()
    const byId = new Map(states.map((state) => [state.jobId, state]))
    let failures = 0
    for (const job of config.jobs) {
        const state = byId.get(job.id)
        const next = state?.nextRunAt ? new Date(state.nextRunAt).toISOString() : "ainda não agendada"
        const status = state?.lastStatus === "error" ? "erro na última execução" : state?.lastStatus === "ok" ? "última execução OK" : "sem execuções"
        if (state?.lastStatus === "error") failures++
        emit(
            !job.enabled ? "info" : state?.lastStatus === "error" ? "warn" : "info",
            `• ${job.label}: ${job.enabled ? describeSchedule(job.schedule) : "desativada"} — ${status}; próxima: ${next}`,
        )
    }
    if (!config.schedulerEnabled) fail("Agendador desligado")
    return failures > 0 ? `Agendador ativo; ${failures} rotina(s) com erro na última execução` : "Agendador ativo e rotinas em dia"
}

// ---------------------------------------------------------------------------
// Consulta de CEP: um CEP conhecido (Praça da Sé) pelo mesmo caminho do cadastro
// ---------------------------------------------------------------------------

const SAMPLE_CEP = "01001000"

const testCep: IntegrationTester = async ({ emit }) => {
    const { url } = await getIntegrationConfig("cep")
    if (!url) fail("URL da API de CEP não configurada: a busca está desligada e o endereço é preenchido à mão")
    emit("step", `GET ${url.replace(/\/+$/, "")}/${SAMPLE_CEP}/json/`)
    let address: Awaited<ReturnType<typeof lookupCep>>
    try {
        address = await lookupCep(SAMPLE_CEP)
    } catch {
        // `lookupCep` já registra no log a causa (rede, tempo limite, HTTP ou corpo fora do formato).
        fail("Provedor de CEP indisponível ou fora do formato do ViaCEP")
    }
    if (!address?.cidade || !address.uf) fail(`O provedor não reconheceu o CEP ${SAMPLE_CEP}: confira se a URL segue o formato do ViaCEP`)
    emit("success", `CEP ${SAMPLE_CEP}: ${address.cidade}/${address.uf}`)
    return "Consulta de CEP respondendo"
}

// ---------------------------------------------------------------------------
// Atendimento: só preferências (sem serviço externo)
// ---------------------------------------------------------------------------

const testAtendimento: IntegrationTester = async ({ emit }) => {
    const { perfilNoBalao } = await getIntegrationConfig("atendimento")
    emit("success", `Perfil no balão: ${perfilNoBalao === "todos" ? "em todas as mensagens de pessoas" : "só de quem não é o responsável"}`)
    return "Preferências do atendimento carregadas"
}

const testPlanos: IntegrationTester = async ({ emit }) => {
    const { getPlansSettings } = await import("@/features/plans/services/plans-service")
    const settings = await getPlansSettings()
    const ativos = settings.planos.filter((plano) => plano.ativo).length
    emit("success", settings.planos.length ? `${settings.planos.length} plano(s) cadastrado(s), ${ativos} ativo(s) na página inicial` : "Nenhum plano cadastrado: a seção Planos não aparece na página inicial")
    const padrao = settings.planos.find((plano) => plano.padrao)
    if (settings.planos.length) emit(padrao ? "success" : "warn", padrao ? `Plano padrão das empresas: ${padrao.nome}` : "Nenhum plano padrão: as empresas ficam sem limites")
    return "Planos carregados"
}

const testLanding: IntegrationTester = async ({ emit }) => {
    const { getLandingOverview } = await import("@/features/landing/services/landing-service")
    const { vigente } = await getLandingOverview()
    emit("success", vigente ? `Versão vigente: ${vigente.versao}` : "Nenhuma versão publicada: a página de apresentação usa os textos de fábrica")
    return vigente ? "Página de apresentação publicada" : "Página de apresentação com os textos de fábrica"
}

const testGuides: IntegrationTester = async ({ emit }) => {
    const { ensureFactoryGuides } = await import("@/features/guides/services/guide-factory")
    const { listGuides } = await import("@/features/guides/services/guide-service")
    const aviso = await ensureFactoryGuides()
    if (aviso) emit("warn", aviso)
    const guides = await listGuides("ativos")
    const missing = guides.filter((guide) => guide.alvosAusentes > 0).length
    emit(guides.length ? "success" : "warn", guides.length ? `${guides.length} guia(s) ativo(s)` : "Nenhum guia ativo: nenhuma tela mostra guia")
    if (missing) emit("warn", `${missing} guia(s) apontam para elemento não encontrado na última verificação`)
    return guides.length ? "Guias ativos" : "Sem guias ativos"
}

/** Testes das integrações próprias do CRM (as dos módulos da biblioteca vêm com o módulo). */
export const INTEGRATION_TESTERS: Record<Exclude<IntegrationId, ModuleIntegrationId>, IntegrationTester> = {
    pusher: testPusher,
    smtp: testSmtp,
    storage_s3: testStorage,
    crm_api: testCrmApi,
    crons: testCrons,
    cep: testCep,
    atendimento: testAtendimento,
    meta: testMeta,
    evolution: testEvolution,
    planos: testPlanos,
    landing: testLanding,
    guides: testGuides,
    ...AI_TESTERS,
}
