import { dbConnect } from "@/lib/db"
import { MetaWebhookState, type IMetaWebhookState } from "@/lib/db/models/MetaWebhookState"
import { appBaseUrl } from "@/lib/http/app-base-url"
import type { MetaWebhookStatusDto } from "./webhook-status-dto"

export type { MetaWebhookStatusDto }
export { appBaseUrl }

/** Caminho fixo do webhook da Meta (rota pública `src/app/api/webhooks/meta`). */
export const META_WEBHOOK_PATH = "/api/webhooks/meta"

const iso = (value: Date | null | undefined) => (value ? new Date(value).toISOString() : null)

export async function getMetaWebhookStatus(requestOrigin: string): Promise<MetaWebhookStatusDto> {
    await dbConnect()
    const state = (await MetaWebhookState.findById("global").lean()) as IMetaWebhookState | null
    return {
        url: `${appBaseUrl(requestOrigin)}${META_WEBHOOK_PATH}`,
        ultimoEvento: state?.lastEventAt
            ? { em: iso(state.lastEventAt)!, resultado: state.lastOutcome ?? "processado", detalhe: state.lastDetail ?? null, processadoEm: iso(state.lastProcessedAt) }
            : null,
        assinaturaInvalida: state?.lastInvalidSignatureAt ? { em: iso(state.lastInvalidSignatureAt)!, total: state.invalidSignatureCount ?? 0 } : null,
    }
}
