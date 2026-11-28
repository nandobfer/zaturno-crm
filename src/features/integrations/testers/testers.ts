import { verifyConnection } from "@/lib/email/mailer"
import { checkBucket } from "@/lib/storage/s3"
import { getIntegrationConfig, getInternalBaseUrl } from "@/lib/integrations/config"
import type { IntegrationId } from "@/lib/integrations/catalog"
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
import { testEngramind } from "@/features/engramind/server/tester"
import { testPayments } from "@/features/billing/services/payments-tester"
import { testFxPtax, testModelsDev } from "@/features/ai-billing/server/testers"
import { testPerfix } from "@/features/perfix/server/tester"
import { describeFetchError, fail, IntegrationTestError, stepSignal, warnResult, type IntegrationTester } from "./types"

// ---------------------------------------------------------------------------
// Autenticação: credenciais OAuth do Google (troca de código inválido no token endpoint)
// ---------------------------------------------------------------------------

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"

const GOOGLE_OPENID_CONFIGURATION_URL = "https://accounts.google.com/.well-known/openid-configuration"

/**
 * Autenticação (ZC-71): métodos de entrada ligados, durações da sessão (renovação ≤ duração), o documento OpenID do
 * Google e as credenciais OAuth (código de teste, sem login real). Google desligado ou sem credenciais é aviso: a
 * entrada por e-mail e senha continua.
 */
const testAuth: IntegrationTester = async ({ emit, signal }) => {
    const config = await getIntegrationConfig("auth")
    const { effectiveSignInMethods } = await import("@/features/auth/services/auth-integration")
    const googleConfigured = Boolean(config.clientId?.trim() && config.clientSecret?.trim())
    const methods = effectiveSignInMethods({ emailPasswordEnabled: config.emailPasswordEnabled, googleEnabled: config.googleEnabled, googleConfigured })
    emit("info", `Métodos de entrada: ${[methods.emailPassword && "e-mail e senha", methods.google && "Google"].filter(Boolean).join(" e ")}`)
    if (config.emailPasswordEnabled === false && !methods.google) emit("warn", "E-mail e senha está desligado, mas o Google não está utilizável: a entrada por senha continua ligada")

    emit("info", `Sessão: ${config.sessionMaxAgeDays} dia(s), renovada a cada ${config.sessionUpdateAgeDays} dia(s)`)
    if (!(config.sessionMaxAgeDays > 0) || !(config.sessionUpdateAgeDays > 0)) fail("As durações da sessão precisam ser maiores que zero")
    if (config.sessionUpdateAgeDays > config.sessionMaxAgeDays) fail("A renovação da sessão não pode ser maior que a duração da sessão")
    emit("success", "Durações da sessão válidas")

    if (config.googleEnabled === false) return warnResult("Entrar com Google desligado: só e-mail e senha")
    if (!googleConfigured) return warnResult("Client ID ou Client secret não configurados: o login com Google fica oculto")
    const clientId = config.clientId!.trim()
    const clientSecret = config.clientSecret!.trim()
    if (!clientId.endsWith(".apps.googleusercontent.com")) emit("warn", "O Client ID não termina em .apps.googleusercontent.com")

    emit("step", `GET ${GOOGLE_OPENID_CONFIGURATION_URL}`)
    try {
        const discovery = await fetch(GOOGLE_OPENID_CONFIGURATION_URL, { cache: "no-store", signal: stepSignal(signal, 20_000) })
        if (!discovery.ok) fail(`O Google respondeu HTTP ${discovery.status} ao documento OpenID`)
    } catch (error) {
        if (error instanceof IntegrationTestError) throw error
        fail(`Não foi possível conectar ao Google: ${describeFetchError(error)}`)
    }
    emit("success", "Documento OpenID do Google acessível")

    emit("step", `POST ${GOOGLE_TOKEN_URL} (código de teste, sem login real)`)
    let res: Response
    try {
        res = await fetch(GOOGLE_TOKEN_URL, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
                grant_type: "authorization_code",
                code: "zaturno-crm-connection-test",
                client_id: clientId,
                client_secret: clientSecret,
                redirect_uri: "http://localhost",
            }),
            cache: "no-store",
            signal: stepSignal(signal, 20_000),
        })
    } catch (error) {
        fail(`Não foi possível conectar ao Google: ${describeFetchError(error)}`)
    }
    const body = (await res.json().catch(() => ({}))) as { error?: string; error_description?: string }
    // Com credenciais válidas o Google recusa só o código de teste (invalid_grant/redirect).
    if (body.error === "invalid_client" || body.error === "unauthorized_client") fail(`O Google recusou as credenciais: ${body.error_description ?? body.error}`)
    if (body.error && body.error !== "invalid_grant" && body.error !== "redirect_uri_mismatch") {
        return warnResult(`Resposta inesperada do Google: ${body.error_description ?? body.error}`)
    }
    emit("success", "Client ID e Client secret aceitos pelo Google")
    emit("info", "Confirme no console do Google o redirecionamento autorizado: <URL do app>/api/auth/callback/google")
    return "Métodos de entrada e credenciais OAuth do Google válidos"
}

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

const testExa: IntegrationTester = async ({ emit, signal }) => {
    const { getIntegrationConfig: read } = await import("@/lib/integrations/config")
    if (!(await read("exa")).apiKey) fail("API key do Exa.ai não configurada: o Agente Garimpeiro não consegue buscar empresas")
    const { exaEngine, EXA_BASE_URL } = await import("@/lib/web-search/exa/client")
    emit("step", `POST ${EXA_BASE_URL}/search (1 resultado de teste)`)
    const out = await exaEngine.search({ consulta: "empresas de software no Brasil", quantidade: 1, maxCaracteres: 200, signal: stepSignal(signal, 30_000) })
    if (!out.ok) fail(out.error)
    emit("success", `Busca respondeu em ${out.durationMs} ms com ${out.data.length} resultado(s)`)
    return "Exa.ai respondendo"
}

// ---------------------------------------------------------------------------
// Atendimento: só preferências (sem serviço externo)
// ---------------------------------------------------------------------------

const testAtendimento: IntegrationTester = async ({ emit }) => {
    const { perfilNoBalao } = await getIntegrationConfig("atendimento")
    emit("success", `Perfil no balão: ${perfilNoBalao === "todos" ? "em todas as mensagens de pessoas" : "só de quem não é o responsável"}`)
    return "Preferências do atendimento carregadas"
}

/** Tema (ZC-71): documento do tema legível e os arquivos de marca enviados alcançáveis no storage. */
const testTema: IntegrationTester = async ({ emit }) => {
    const { getPlatformAssetFile, getPlatformThemeSettings } = await import("@/features/platform-theme/services/platform-theme-service")
    const settings = await getPlatformThemeSettings()
    emit("success", `Cor primária: ${settings.primaria ?? "a de fábrica"}`)
    const enviados = (Object.keys(settings.assets) as Array<keyof typeof settings.assets>).filter((asset) => settings.assets[asset].personalizado)
    if (!enviados.length) {
        emit("success", "Logos e ícones de fábrica")
        return "Tema da plataforma carregado"
    }
    const { headFile } = await import("@/lib/storage/s3")
    const missing: string[] = []
    for (const asset of enviados) {
        const file = await getPlatformAssetFile(asset)
        if (!file) continue
        emit("step", `HEAD do arquivo ${asset}`)
        try {
            await headFile(file.key)
        } catch {
            missing.push(asset)
        }
    }
    if (missing.length) return warnResult(`Arquivo(s) de marca não encontrado(s) no storage: ${missing.join(", ")} (a tela usa o de fábrica)`)
    emit("success", `${enviados.length} arquivo(s) de marca enviados e alcançáveis; os demais seguem o padrão de fábrica`)
    return "Tema da plataforma carregado"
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

const testTermos: IntegrationTester = async ({ emit }) => {
    const { getCurrentLegal } = await import("@/features/legal/services/legal-service")
    const vigente = await getCurrentLegal()
    emit(vigente ? "success" : "warn", vigente ? `Versão vigente: ${vigente.versao}` : "Nenhuma versão publicada: o cadastro de novos usuários fica fechado")
    return vigente ? "Termos publicados" : "Termos não publicados"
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

export const INTEGRATION_TESTERS: Record<IntegrationId, IntegrationTester> = {
    auth: testAuth,
    perfix: testPerfix,
    pusher: testPusher,
    smtp: testSmtp,
    storage_s3: testStorage,
    crm_api: testCrmApi,
    crons: testCrons,
    cep: testCep,
    exa: testExa,
    atendimento: testAtendimento,
    meta: testMeta,
    evolution: testEvolution,
    engramind: testEngramind,
    tema: testTema,
    planos: testPlanos,
    termos: testTermos,
    landing: testLanding,
    guides: testGuides,
    pagamentos: testPayments,
    fx_ptax: testFxPtax,
    models_dev: testModelsDev,
    ...AI_TESTERS,
}
