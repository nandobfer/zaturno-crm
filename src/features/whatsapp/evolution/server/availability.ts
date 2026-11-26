import { loggerFor } from "@/lib/logger"
import { evolution, EvolutionError, evolutionTarget } from "./client"

/**
 * O servidor do WhatsApp Web está configurado e no ar? Consulta barata e local da Evolution (`GET /instance/fetchInstances`,
 * 5 s) com cache de 30 s por processo, usada pela lista de instâncias (que nunca falha por causa do servidor) e pelas ações
 * que precisam dele. Não usa o `GET /`: na 2.3.8 ele consulta `web.whatsapp.com` a cada chamada e trava quando essa
 * consulta externa demora, mesmo com a Evolution no ar.
 */

const TTL_MS = 30_000
let cached: { at: number; ok: boolean } | null = null

export async function isWhatsAppWebAvailable(now = Date.now()): Promise<boolean> {
    if (cached && now - cached.at < TTL_MS) return cached.ok
    let ok = false
    try {
        const target = await evolutionTarget()
        await evolution.fetchInstances({ target, timeoutMs: 5_000 })
        ok = true
    } catch (error) {
        loggerFor({}).warn({ code: error instanceof EvolutionError ? error.code : "UNKNOWN" }, "[whatsapp-web] Servidor indisponível")
    }
    cached = { at: now, ok }
    return ok
}

/** Esquece o resultado guardado ("Tentar novamente" e salvar a integração). */
export function resetWhatsAppWebAvailability(): void {
    cached = null
}
