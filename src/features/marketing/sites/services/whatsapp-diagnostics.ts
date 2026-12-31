import { MarketingWhatsAppButton, type IMarketingWhatsAppButton } from "@/lib/db/models/MarketingWhatsAppButton"
import type { IMarketingSite } from "@/lib/db/models/MarketingSite"
import { loggerFor } from "@/lib/logger"
import { publishMarketingUpdated } from "../../services/events"
import type { ButtonStatus } from "../constants"
import type { WhatsAppButtonDto } from "../types"
import type { WhatsAppDestination } from "./whatsapp-destination"

/** Situação dos botões de WhatsApp (ZC-97). A falta de vínculo nunca é tratada como falha: o CRM não sabe o motivo. */
const DETECTION_THROTTLE_MS = 5 * 60_000

type SiteState = Pick<IMarketingSite, "ativo" | "detectadoEm" | "ultimaComunicacaoEm">

/** `totais` = a pessoa alcança todas as filiais e pode ver a origem; sem isso, a situação não revela o movimento. */
export function buttonStatus(button: IMarketingWhatsAppButton, site: SiteState, destination: WhatsAppDestination | undefined, totais: boolean): ButtonStatus {
    if (!button.ativo || !site.ativo) return "pausado"
    if (!destination || destination.situacao === "indisponivel") return "destino_indisponivel"
    if (destination.situacao === "leads_desligados") return "leads_desligados"
    if (!site.detectadoEm) return "aguardando_instalacao"
    if (totais && button.vinculadas > 0) return "recebendo"
    if (!button.detectadoEm) return site.ultimaComunicacaoEm && site.ultimaComunicacaoEm > button.configuradoEm ? "nao_encontrado" : "pronto"
    return totais && button.emitidas > 0 ? "aguardando_conversa" : "pronto"
}

export function buttonDto(button: IMarketingWhatsAppButton, site: SiteState, destination: WhatsAppDestination | undefined, totais: boolean): WhatsAppButtonDto {
    return {
        id: String(button._id),
        nome: button.nome,
        identificador: button.identificador,
        seletor: button.seletor,
        whatsappNumberId: String(button.whatsappNumberId),
        numero: destination ? { titulo: destination.titulo, canal: destination.canal, telefone: destination.telefone } : null,
        mensagem: button.mensagem,
        ativo: button.ativo,
        situacao: buttonStatus(button, site, destination, totais),
        motivo: destination ? destination.motivo : "O número não existe mais. Escolha outro.",
        detectadoEm: button.detectadoEm?.toISOString() ?? null,
        totais: totais ? { emitidas: button.emitidas, vinculadas: button.vinculadas, ultimoVinculoEm: button.ultimoVinculoEm?.toISOString() ?? null } : null,
        versao: button.versao,
    }
}

/** O script achou estes botões numa página. Falha aqui nunca afeta o site. */
export async function markButtonsFound(site: Pick<IMarketingSite, "_id" | "companyId">, identificadores: readonly string[], now = new Date()): Promise<void> {
    if (identificadores.length === 0) return
    const where = { companyId: site.companyId, siteId: site._id, identificador: { $in: [...identificadores] }, ativo: true }
    try {
        const first = await MarketingWhatsAppButton.updateMany({ ...where, detectadoEm: null }, { $set: { detectadoEm: now } })
        await MarketingWhatsAppButton.updateMany({ ...where, detectadoEm: { $lt: new Date(now.getTime() - DETECTION_THROTTLE_MS) } }, { $set: { detectadoEm: now } })
        if (first.modifiedCount > 0) await publishMarketingUpdated(String(site.companyId))
    } catch (error) {
        loggerFor({ companyId: String(site.companyId), module: "marketing" }).warn({ err: error }, "[marketing] Detecção do botão de WhatsApp não gravada")
    }
}
