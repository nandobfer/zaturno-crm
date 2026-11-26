import type { IWhatsAppWebInstance } from "@/lib/db/models/WhatsAppWebInstance"
import { loggerFor } from "@/lib/logger"
import { connectionStateOf, numberToJid } from "./constants"
import { evolution } from "./server/client"

/**
 * Confirmação de leitura (e "Digitando") pelo WhatsApp Web (ZC-47): `markMessageAsRead` da Evolution e, com
 * "Digitando" ligado, a presença `composing` (some sozinha). Mesmos modos dos números da Meta. Nunca lança; instância
 * desativada, removida ou desconectada não envia nada.
 */
export async function markWebMessageRead(instance: Pick<IWhatsAppWebInstance, "_id" | "companyId" | "evolutionName" | "ativo" | "removidaEm" | "state">, celular: string, channelMessageId: string, typing = false): Promise<boolean> {
    if (instance.ativo === false || instance.removidaEm || connectionStateOf(instance.state) !== "connected") return false
    const remoteJid = numberToJid(celular)
    try {
        await evolution.markAsRead(instance.evolutionName, [{ id: channelMessageId, remoteJid, fromMe: false }])
        if (typing) await evolution.sendPresence(instance.evolutionName, { number: celular.replace(/\D/g, ""), presence: "composing", delay: 3_000 })
        return true
    } catch (error) {
        loggerFor({ companyId: String(instance.companyId) }).warn({ instanceId: String(instance._id), err: error instanceof Error ? error.message : String(error) }, "[whatsapp-web] Confirmação de leitura não enviada")
        return false
    }
}
