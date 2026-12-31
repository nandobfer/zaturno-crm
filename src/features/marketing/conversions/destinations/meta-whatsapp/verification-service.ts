import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { decryptSecret } from "@/lib/crypto/secretBox"
import { MarketingMetaWhatsAppConnection, type IMarketingMetaWhatsAppConnection, type IMetaVerification } from "@/lib/db/models/MarketingMetaWhatsAppConnection"
import { observeMetaAttempt, observeMetaHttp } from "@/lib/analytics/metrics"
import { findSendingNumber } from "@/features/whatsapp/numbers/directory"
import { assertCanConfigureMarketing, assertCanManageSends } from "../../../services/access"
import { assertRevision, findConnection, saveConnection, settleConnection } from "./connection-service"
import { META_REQUIRED_PERMISSIONS, type AttentionCode, type CheckKey, type CheckResult } from "./constants"
import { INVALID_RESPONSE, listIds, metaGet, metaListHas, sendMetaEvent, type MetaResponse } from "./graph-client"
import { interpretSend } from "./outcome"
import type { MetaConversionEvent } from "./payload"
import type { ConnectionTestInput } from "./schemas"
import type { MetaConnectionDto, MetaTestDto } from "./types"

/** Verificação dos ativos e teste externo (ZC-100). Nenhum dos dois ativa a transmissão. */

type Failure = Extract<MetaResponse, { ok: false }>
type Checks = Record<CheckKey, CheckResult>

const unavailable = () => new DomainError(502, "A Meta não respondeu agora. Nada foi alterado; tente de novo em instantes.", "META_UNAVAILABLE")

/** Indisponibilidade não vira resultado: a verificação anterior continua valendo. */
function denied(failure: Failure): Failure {
    if (failure.falha === "rede" || failure.falha === "ambiguo" || failure.falha === "limite") throw unavailable()
    return failure
}

function openCredential(connection: IMarketingMetaWhatsAppConnection): string {
    try {
        return decryptSecret(connection.credencial)
    } catch {
        throw new DomainError(409, "Não foi possível ler a credencial guardada. Reconecte com um token válido.", "META_CREDENTIAL_UNREADABLE")
    }
}

/**
 * Leitura do guia "Conversions API for Business Messaging" (v27.0): `GET /{waba}/dataset` recupera o conjunto de dados e
 * devolve o id. O `POST` no mesmo endereço criaria um conjunto de dados e nunca é usado.
 */
const datasetIds = (data: Record<string, unknown>): string[] | null => (data.id ? [String(data.id)] : listIds(data))

export async function checkAssets(assets: { wabaId: string; phoneNumberId: string; datasetId: string; contaAnuncios: string }, token: string): Promise<{ itens: Checks; credencialInvalida: boolean }> {
    const { wabaId, phoneNumberId, datasetId, contaAnuncios } = assets
    const [permissions, dataset, linked, number, account] = await Promise.all([
        metaGet("me/permissions", token),
        metaGet(`${datasetId}?fields=id`, token),
        metaGet(`${wabaId}/dataset`, token),
        metaListHas(`${wabaId}/phone_numbers`, token, phoneNumberId),
        metaListHas(`act_${contaAnuncios}/adspixels`, token, datasetId),
    ])
    const failures = [permissions, dataset, linked, number, account].flatMap((item) => (item.ok ? [] : [denied(item)]))
    const linkedIds = linked.ok ? datasetIds(linked.data) : null
    // 2xx fora do formato não comprova nem desmente: a verificação anterior continua valendo.
    if ((permissions.ok && !Array.isArray(permissions.data.data)) || (dataset.ok && !dataset.data.id) || (linked.ok && !linkedIds)) denied(INVALID_RESPONSE)
    const found = (value: boolean): CheckResult => (value ? "ok" : "divergente")
    const rows = permissions.ok && Array.isArray(permissions.data.data) ? (permissions.data.data as Array<{ permission?: string; status?: string }>) : null
    const granted = (name: string) => Boolean(rows?.some((item) => item.permission === name && item.status === "granted"))
    return {
        itens: {
            numero: number.ok ? found(number.found) : "nao_comprovado",
            conta_whatsapp: linkedIds ? found(linkedIds.includes(datasetId)) : "nao_comprovado",
            conjunto_dados: dataset.ok && String(dataset.data.id) === datasetId ? "ok" : "nao_comprovado",
            conta_anuncios: account.ok ? found(account.found) : "nao_comprovado",
            permissoes: rows ? found(META_REQUIRED_PERMISSIONS.every(granted)) : "nao_comprovado",
        },
        credencialInvalida: failures.some((item) => item.falha === "credencial"),
    }
}

export function attentionFor(itens: Checks, credencialInvalida: boolean): AttentionCode | null {
    if (credencialInvalida) return "credencial_invalida"
    if (itens.permissoes === "divergente") return "permissao_negada"
    return Object.values(itens).includes("divergente") ? "associacao_invalida" : null
}

export async function verifyConnection(ctx: CompanyContext, id: string): Promise<MetaConnectionDto> {
    await assertCanConfigureMarketing(ctx)
    const before = await findConnection(ctx.companyId, id)
    const number = await findSendingNumber(ctx.companyId, String(before.whatsappNumberId))
    if (number?.canal !== "meta" || !number.number) throw new DomainError(422, "O número do vínculo foi removido. Escolha outro antes de verificar.", "META_NUMBER_REQUIRED")
    // A conta do número mudou depois do cadastro: salvar o vínculo de novo atualiza a referência.
    if (number.number.wabaId !== before.wabaId) throw new DomainError(422, "A conta do WhatsApp do número mudou. Edite e salve o vínculo antes de verificar.", "META_WABA_CHANGED")
    const { itens, credencialInvalida } = await checkAssets({ wabaId: before.wabaId, phoneNumberId: number.number.phoneNumberId, datasetId: before.datasetId, contaAnuncios: before.contaAnuncios }, openCredential(before))
    const em = new Date()
    const codigo = attentionFor(itens, credencialInvalida)
    const verificacao: IMetaVerification = { em, itens: (Object.entries(itens) as Array<[CheckKey, CheckResult]>).map(([chave, resultado]) => ({ chave, resultado })), aprovada: Object.values(itens).every((item) => item === "ok") }
    // Sair da atenção, ou perder a comprovação, nunca deixa a transmissão ligada: ela exige ativar de novo.
    const stop = before.modo === "transmissao" && (Boolean(before.atencao) || !verificacao.aprovada)
    const after = await saveConnection(ctx, before, { verificacao, atencao: codigo ? { codigo, em } : null, ...(stop ? { modo: "pausado", ativadaEm: null } : {}) })
    return settleConnection(ctx, before, after, "verificacao")
}

/** Clique fictício: o teste nunca usa dado de contato nem clique real. */
const TEST_CLICK = "teste_zaturno"
const TEST_MESSAGES: Record<MetaTestDto["resultado"], string> = {
    recebido: "A Meta recebeu o evento de teste. Confira na aba Testar eventos.",
    recusado: "A Meta recusou o evento de teste. Confira o código e as permissões. Um clique fictício também pode ser recusado.",
    sem_confirmacao: "A Meta não confirmou o recebimento. Confira na aba Testar eventos.",
}

export async function testConnection(ctx: CompanyContext, id: string, input: ConnectionTestInput): Promise<MetaTestDto> {
    await assertCanManageSends(ctx)
    const connection = await findConnection(ctx.companyId, id)
    assertRevision(connection, input.revisao)
    if (!connection.verificacao?.aprovada || connection.atencao) throw new DomainError(422, "Verifique o vínculo com a Meta antes de testar.", "META_CONNECTION_PENDING")
    const event: MetaConversionEvent = {
        event_name: input.eventoMeta,
        event_time: Math.floor(Date.now() / 1000),
        action_source: "business_messaging",
        messaging_channel: "whatsapp",
        user_data: { whatsapp_business_account_id: connection.wabaId, ctwa_clid: TEST_CLICK },
        ...(input.eventoMeta === "Purchase" ? { custom_data: { value: 1, currency: "BRL" } } : {}),
    }
    const outcome = interpretSend(await sendMetaEvent(connection.datasetId, openCredential(connection), event, input.codigoTeste))
    if (outcome.tipo === "repetir") throw unavailable()
    const resultado = outcome.tipo === "aceito" ? "recebido" : outcome.tipo === "incerto" ? "sem_confirmacao" : "recusado"
    observeMetaHttp(resultado === "recebido" ? "aceito" : resultado === "sem_confirmacao" ? "incerto" : "falha")
    observeMetaAttempt("validacao_externa", resultado === "recebido" ? "validado" : resultado === "sem_confirmacao" ? "incerto" : "falha")
    const ultimoTeste = { em: new Date(), resultado } as const
    // Não muda a revisão: um teste não interfere no que está sendo enviado. Só vale para o destino testado.
    const saved = await MarketingMetaWhatsAppConnection.updateOne({ _id: connection._id, companyId: connection.companyId, revisao: connection.revisao }, { $set: { ultimoTeste } })
    if (saved.matchedCount === 0) throw new DomainError(409, "O vínculo mudou durante o teste. O resultado não foi guardado; teste de novo.", "META_CONNECTION_CONFLICT")
    const conexao = await settleConnection(ctx, connection, { ...connection, ultimoTeste }, "teste")
    return { resultado, mensagem: TEST_MESSAGES[resultado], conexao }
}
