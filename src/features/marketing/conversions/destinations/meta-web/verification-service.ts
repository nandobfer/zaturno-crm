import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { decryptSecret } from "@/lib/crypto/secretBox"
import { MarketingMetaWebConnection, type IMarketingMetaWebConnection } from "@/lib/db/models/MarketingMetaWebConnection"
import { observeMetaWebAttempt, observeMetaWebHttp } from "@/lib/analytics/metrics"
import { assertCanConfigureMarketing, assertCanManageSends } from "../../../services/access"
import { assertRevision } from "../meta/connection-rules"
import { INVALID_RESPONSE, metaGet, metaListHas, sendMetaEvent, type MetaResponse } from "../meta/graph-client"
import { interpretSend } from "../meta/outcome"
import { findUsable, saveConnection, settleConnection } from "./connection-service"
import { PURCHASE_EVENT, WEB_SEND_PERMISSIONS, type AttentionCode, type CheckResult, type WebCheckKey } from "./constants"
import type { MetaWebEvent } from "./payload"
import type { WebConnectionTestInput } from "./schemas"
import { hashedEmail } from "./signals"
import type { MetaWebConnectionDto, MetaWebTestDto } from "./types"

/** Verificação dos ativos e teste externo da Meta Ads (ZC-99). Nenhum dos dois ativa a transmissão. */

type Failure = Extract<MetaResponse, { ok: false }>
type Checks = Partial<Record<WebCheckKey, CheckResult>>

const unavailable = () => new DomainError(502, "A Meta não respondeu agora. Nada foi alterado; tente de novo em instantes.", "META_UNAVAILABLE")

/** Indisponibilidade não vira resultado: a verificação anterior continua valendo. */
function denied(failure: Failure): Failure {
    if (failure.falha === "rede" || failure.falha === "ambiguo" || failure.falha === "limite") throw unavailable()
    return failure
}

function openCredential({ credencial }: IMarketingMetaWebConnection): string {
    try {
        return decryptSecret(credencial!)
    } catch {
        throw new DomainError(409, "Não foi possível ler a credencial guardada. Reconecte com um token válido.", "META_CREDENTIAL_UNREADABLE")
    }
}

type Assets = Pick<IMarketingMetaWebConnection, "contaAnuncios" | "empresaMetaId" | "datasetId" | "pixel">

/** Ler o conjunto de dados não prova que ele é da conta informada: dono e associação são conferidos à parte. */
export async function checkAssets({ contaAnuncios, empresaMetaId, datasetId, pixel }: Assets, token: string): Promise<{ itens: Checks; credencialInvalida: boolean }> {
    const [permissions, account, dataset, linked] = await Promise.all([
        metaGet("me/permissions", token),
        metaGet(`act_${contaAnuncios}?fields=id`, token),
        metaGet(`${datasetId}?fields=id,owner_business`, token),
        metaListHas(`act_${contaAnuncios}/adspixels`, token, datasetId),
    ])
    const failures = [permissions, account, dataset, linked].flatMap((item) => (item.ok ? [] : [denied(item)]))
    // 2xx fora do formato não comprova nem desmente: a verificação anterior continua valendo.
    if ((permissions.ok && !Array.isArray(permissions.data.data)) || (account.ok && !account.data.id) || (dataset.ok && !dataset.data.id)) denied(INVALID_RESPONSE)
    const found = (value: boolean): CheckResult => (value ? "ok" : "divergente")
    const rows = permissions.ok ? (permissions.data.data as Array<{ permission?: string; status?: string }>) : null
    // Sem permissão de negócios a Meta omite o dono: não comprovado, nunca divergente.
    const owner = dataset.ok ? (dataset.data.owner_business as { id?: unknown } | undefined)?.id : undefined
    return {
        itens: {
            conta_anuncios: account.ok ? "ok" : "nao_comprovado",
            conjunto_dados: dataset.ok ? found(String(dataset.data.id) === datasetId) : "nao_comprovado",
            empresa: owner ? found(String(owner) === empresaMetaId) : "nao_comprovado",
            associacao: linked.ok ? found(linked.found) : "nao_comprovado",
            permissoes: rows ? found(WEB_SEND_PERMISSIONS.some((name) => rows.some((row) => row.permission === name && row.status === "granted"))) : "nao_comprovado",
            ...(pixel.modo === "existente" ? { pixel: found(pixel.pixelId === datasetId) } : {}),
        },
        credencialInvalida: failures.some((item) => item.falha === "credencial"),
    }
}

export function attentionFor(itens: Checks, credencialInvalida: boolean): AttentionCode | null {
    if (credencialInvalida) return "credencial_invalida"
    if (itens.permissoes === "divergente") return "permissao_negada"
    return Object.values(itens).includes("divergente") ? "associacao_invalida" : null
}

export async function verifyConnection(ctx: CompanyContext, id: string): Promise<MetaWebConnectionDto> {
    await assertCanConfigureMarketing(ctx)
    const before = await findUsable(ctx.companyId, id)
    const { itens, credencialInvalida } = await checkAssets(before, openCredential(before))
    const em = new Date()
    const codigo = attentionFor(itens, credencialInvalida)
    const verificacao = { em, itens: Object.entries(itens).map(([chave, resultado]) => ({ chave, resultado })), aprovada: Object.values(itens).every((item) => item === "ok") }
    // Sair da atenção, ou perder a comprovação, nunca deixa a transmissão ligada: ela exige ativar de novo.
    const stop = before.modo === "transmissao" && (Boolean(before.atencao) || !verificacao.aprovada)
    const after = await saveConnection(ctx, before, { verificacao, atencao: codigo ? { codigo, em } : null, ...(stop ? { modo: "pausado", ativadaEm: null } : {}) })
    return settleConnection(ctx, before, after, "verificacao")
}

/** Pessoa fictícia: o teste nunca usa dado de contato, de visita nem do servidor. */
export const testEvent = (eventoMeta: string, now: Date): MetaWebEvent => ({
    event_name: eventoMeta,
    event_time: Math.floor(now.getTime() / 1000),
    event_id: `teste-zaturno-${now.getTime()}`,
    action_source: "website",
    event_source_url: "https://example.com/teste-zaturno",
    user_data: { em: [hashedEmail("teste@example.com")!], client_user_agent: "Mozilla/5.0 (teste do Zaturno CRM)" },
    ...(eventoMeta === PURCHASE_EVENT ? { custom_data: { value: 1, currency: "BRL" } } : {}),
})

const TEST_MESSAGES: Record<MetaWebTestDto["resultado"], string> = {
    recebido: "A Meta recebeu o evento de teste. Confira na aba Testar eventos.",
    recusado: "A Meta recusou o evento de teste. Confira o código e as permissões.",
    sem_confirmacao: "A Meta não confirmou o recebimento. Confira na aba Testar eventos.",
}

export async function testConnection(ctx: CompanyContext, id: string, input: WebConnectionTestInput): Promise<MetaWebTestDto> {
    await assertCanManageSends(ctx)
    const connection = await findUsable(ctx.companyId, id)
    assertRevision(connection, input.revisao)
    if (!connection.verificacao?.aprovada || connection.atencao) throw new DomainError(422, "Verifique o vínculo com a Meta antes de testar.", "META_CONNECTION_PENDING")
    const outcome = interpretSend(await sendMetaEvent(connection.datasetId, openCredential(connection), testEvent(input.eventoMeta, new Date()), input.codigoTeste))
    if (outcome.tipo === "repetir") throw unavailable()
    const resultado = outcome.tipo === "aceito" ? "recebido" : outcome.tipo === "incerto" ? "sem_confirmacao" : "recusado"
    observeMetaWebHttp(resultado === "recebido" ? "aceito" : resultado === "sem_confirmacao" ? "incerto" : "falha")
    observeMetaWebAttempt("validacao_externa", resultado === "recebido" ? "validado" : resultado === "sem_confirmacao" ? "incerto" : "falha")
    const ultimoTeste = { em: new Date(), resultado } as const
    // Não muda a revisão: um teste não interfere no que está sendo enviado. Só vale para o destino testado.
    const saved = await MarketingMetaWebConnection.updateOne({ _id: connection._id, companyId: connection.companyId, revisao: connection.revisao }, { $set: { ultimoTeste } })
    if (saved.matchedCount === 0) throw new DomainError(409, "O vínculo mudou durante o teste. O resultado não foi guardado; teste de novo.", "META_CONNECTION_CONFLICT")
    const conexao = await settleConnection(ctx, connection, { ...connection, ultimoTeste }, "teste")
    return { resultado, mensagem: TEST_MESSAGES[resultado], conexao }
}
