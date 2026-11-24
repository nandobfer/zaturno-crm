import mongoose, { Schema, type Model, type Types } from "mongoose"

/**
 * Configuração da carteira da empresa (`portfolio_settings`, uma por empresa; issue #88): Devolução ao
 * Bolsão (ligada, dias sem contato e dias de aviso). Sem documento, vale o padrão (`RETURN_DEFAULTS`).
 * `importancia` (issue #87): cortes da Importância do cliente e a tarefa atrasada no topo da Prioridade;
 * ausente = padrão (`IMPORTANCE_DEFAULTS`). `resumoMatinal` (issue #90): ligado, horário, dias da semana
 * (0 = domingo) e o template aprovado (cópia do formato e o mapa de variáveis); ausente = padrão
 * (`MORNING_SUMMARY_DEFAULTS`: ligado, 07:00, segunda a sexta, sem template).
 */
export interface IMorningSummaryTemplate {
    templateId: string
    name: string
    language: string
    header: { format: "TEXT"; text: string } | null
    body: { text: string }
    buttons: unknown[]
    variaveis: Record<string, { tipo: string; campo?: string; valor?: string }>
}

/** Configurações › Carteira › Visitas (issue #51); ausente = padrão (`VISIT_DEFAULTS`: desligado). */
export interface IVisitSettings {
    ativo: boolean
    raioMetros: number
    /** Ausente = `false` (visita não realizada só com o compromisso reagendado). */
    checkinAtrasado?: boolean
    ciclo: { alta: number; media: number; baixa: number; sem_compra: number }
    motivosSemVenda: Array<{ id: string; nome: string }>
    formulario: Array<{ id: string; nome: string; tipo: string; obrigatorio: boolean; opcoes: string[] }>
    lembreteTemplate: IMorningSummaryTemplate | null
    /** Número de WhatsApp que envia o lembrete (ZC-37); `null` = sem número escolhido. */
    whatsappNumberId?: Types.ObjectId | string | null
}

export interface IPortfolioSettings {
    _id: Types.ObjectId
    companyId: Types.ObjectId
    devolucao: { ativa: boolean; diasSemContato: number; diasAviso: number }
    importancia?: { corteAlta: number; corteMedia: number; atrasadasPrimeiro: boolean } | null
    /** `whatsappNumberId` (ZC-37): número que envia o resumo; `null` = sem número escolhido. */
    resumoMatinal?: { ativo: boolean; horario: string; dias: number[]; template: IMorningSummaryTemplate | null; whatsappNumberId?: Types.ObjectId | null } | null
    visitas?: IVisitSettings | null
    /** Prazo para vender cliente do Bolsão (issue #245); ausente = padrão (`SALE_TRIAL_DEFAULTS`: ligado, 15, 3). */
    testeBolsao?: { ativo: boolean; dias: number; diasAviso: number } | null
    updatedAt?: Date
}

const portfolioSettingsSchema = new Schema<IPortfolioSettings>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", required: true },
        devolucao: {
            type: new Schema({ ativa: { type: Boolean, default: true }, diasSemContato: { type: Number, default: 90 }, diasAviso: { type: Number, default: 15 } }, { _id: false }),
            default: () => ({ ativa: true, diasSemContato: 90, diasAviso: 15 }),
        },
        testeBolsao: {
            type: new Schema({ ativo: { type: Boolean, default: true }, dias: { type: Number, default: 15 }, diasAviso: { type: Number, default: 3 } }, { _id: false }),
            default: null,
        },
        importancia: {
            type: new Schema({ corteAlta: { type: Number, required: true }, corteMedia: { type: Number, required: true }, atrasadasPrimeiro: { type: Boolean, default: true } }, { _id: false }),
            default: null,
        },
        resumoMatinal: {
            type: new Schema(
                { ativo: { type: Boolean, default: true }, horario: { type: String, default: "07:00" }, dias: { type: [Number], default: [1, 2, 3, 4, 5] }, template: { type: Schema.Types.Mixed, default: null }, whatsappNumberId: { type: Schema.Types.ObjectId, ref: "WhatsAppNumber", default: null } },
                { _id: false },
            ),
            default: null,
        },
        visitas: { type: Schema.Types.Mixed, default: null },
        updatedAt: { type: Date, default: () => new Date() },
    },
    { collection: "portfolio_settings" },
)

portfolioSettingsSchema.index({ companyId: 1 }, { unique: true })

export const PortfolioSettings: Model<IPortfolioSettings> =
    (mongoose.models.PortfolioSettings as Model<IPortfolioSettings>) || mongoose.model<IPortfolioSettings>("PortfolioSettings", portfolioSettingsSchema)
