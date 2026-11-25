import type { Types } from "mongoose"
import type { CompanyContext } from "@/lib/auth/context"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { companyBranchChannel } from "@/lib/pusher/channel-names"

/** Evento de tempo real: dados do cliente que outras telas mostram mudaram (payload só com o id). */
export const CLIENT_UPDATED_EVENT = "client-updated"

/**
 * Campos do cliente que o card do funil mostra (ZC-46): a edição publica `client-updated` só quando
 * um deles muda; outros campos do formulário não refazem o quadro.
 */
export const CARD_CLIENT_FIELDS = ["razaoSocial", "nomeFantasia", "documento", "cidade", "uf", "campos"] as const

export const touchesCard = (depois: Record<string, unknown>) => CARD_CLIENT_FIELDS.some((field) => field in depois)

/** `client-updated` no canal da filial do cliente (sem filial → `-all`), depois da gravação e da auditoria. */
export async function publishClientUpdated(
    ctx: Pick<CompanyContext, "companyId">,
    client: { clientId: string | null; filialId: string | Types.ObjectId | null | undefined },
    /** Vários clientes de uma vez (importação): as filiais deles. */
    extraFiliais: readonly string[] = [],
) {
    await publishCompanyEvent({
        companyId: ctx.companyId,
        filialId: client.filialId ? String(client.filialId) : null,
        event: CLIENT_UPDATED_EVENT,
        payload: client.clientId ? { clientId: client.clientId } : {},
        ...(extraFiliais.length ? { extraChannels: extraFiliais.map((filialId) => companyBranchChannel(ctx.companyId, filialId)) } : {}),
    })
}
