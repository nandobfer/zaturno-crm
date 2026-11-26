import { dbConnect } from "@/lib/db"
import { Company } from "@/lib/db/models/Company"
import { loggerFor } from "@/lib/logger"
import { GARIMPEIRO_GLOBAL_OFF_REASON } from "../constants"
import { planRefusal } from "./plan"
import { garimpeiroState } from "./settings-service"

/**
 * Checagem inicial do turno do Agente Garimpeiro (ZC-50) — ponto ÚNICO, usado ao enfileirar e de novo ao reivindicar
 * da fila. Ordem (que também decide a mensagem): global ligado → empresa ativa e ligada → configuração completa
 * (critério ativo, mínima ≤ total, coluna de andamento, motor configurado) → plano (disponível, nenhum dos seis limites
 * em 100%, vaga em clientes). Recusa não conta execução e não gasta busca. Devolve o motivo (pt-BR) ou `null`.
 */
export async function checkGarimpeiroPreflight(companyId: string, now = new Date()): Promise<string | null> {
    try {
        await dbConnect()
        const company = await Company.exists({ _id: companyId, ativa: true })
        if (!company) return "Empresa inativa"
        const state = await garimpeiroState(companyId)
        if (!state.global) return GARIMPEIRO_GLOBAL_OFF_REASON
        if (!state.settings.ativo) return "O Agente Garimpeiro está desligado nesta empresa"
        // O plano tem a própria mensagem (com o limite atingido); as demais pendências vêm da configuração.
        const config = state.pendencias.filter((item) => item.codigo !== "plano" && item.codigo !== "global")
        if (config.length) return `Configuração incompleta: ${config.map((item) => item.mensagem).join("; ")}`
        return await planRefusal(companyId, now)
    } catch (error) {
        loggerFor({ companyId, module: "garimpeiro" }).error({ err: error }, "[garimpeiro] Falha na checagem inicial do turno")
        return "Não foi possível conferir a configuração agora; a execução foi recusada e tenta de novo no próximo ciclo"
    }
}
