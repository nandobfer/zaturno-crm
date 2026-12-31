import { Types } from "mongoose"
import { Alert } from "@/lib/db/models/Alert"
import { MarketingGoogleConnection } from "@/lib/db/models/MarketingGoogleConnection"
import { MarketingMetaWhatsAppConnection } from "@/lib/db/models/MarketingMetaWhatsAppConnection"
import { MarketingMetaWebConnection } from "@/lib/db/models/MarketingMetaWebConnection"
import { MarketingConversionDelivery as Deliveries, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingConversion } from "@/lib/db/models/MarketingConversion"
import { FACT_LABELS } from "@/features/marketing/conversions/constants"
import { marketingAvailability } from "@/features/marketing/conversions/services/availability"
import { destination, evidence } from "@/features/marketing/dashboard/evidence"
import { group } from "@/features/marketing/dashboard/indicators"
import { day } from "@/features/marketing/dashboard/schemas"
import { lastWeek } from "@/features/marketing/reconciliation/rules"
import { getRetentionPolicy, CONVERSION_PATHS } from "@/features/marketing/services/policy-service"
import { activeConditions } from "@/features/marketing/utils/expiration"
import type { AlertRule, AlertOccurrence } from "./types"

type Type = "marketing_falhas" | "marketing_credencial" | "marketing_queda"
interface Result {
    em: number
    aceito: boolean
    id: string
    config: number | null
}
export function decline(rows: Result[], start: number, min: number, points: number) {
    const periods = [-1, 0].map((i) => rows.filter((r) => r.em >= start + i * 7 * day && r.em < start + (i + 1) * 7 * day))
    if (periods.some((p) => p.length < min || p.some((r) => r.config == null)) || new Set(periods.flat().map((r) => r.config)).size !== 1) return null
    const [a, b] = periods.map((p) => (100 * p.filter((r) => r.aceito).length) / p.length)
    return { queda: a - b >= points - 1e-8, antes: a, depois: b }
}
export function streak(rows: Result[]) {
    const sorted = [...rows].sort((a, b) => b.em - a.em)
    const i = sorted.findIndex((r) => r.aceito)
    return { falhas: i < 0 ? sorted : sorted.slice(0, i), ultimo: sorted[i]?.em }
}
export const marketingRule =
    (tipo: Type): AlertRule =>
    async ({ companyId, now, prazo, config }) => {
        const company = new Types.ObjectId(companyId),
            credentials = tipo === "marketing_credencial"
        const old = await Alert.find({ companyId, tipo, status: { $ne: "fechou_sozinho" } }, "chave ref titulo porque problemaDesde")
            .sort({ problemaDesde: 1 })
            .lean()
        const live = new Map<string, AlertOccurrence>()
        for (const a of old)
            live.set(a.chave.split("|")[0], {
                chave: a.chave,
                titulo: a.titulo,
                porque: a.porque,
                problemaDesde: a.problemaDesde,
                filialId: null,
                responsavelId: null,
                ref: { tipo: a.ref.tipo, id: String(a.ref.id), leadId: null, clientId: null },
            })
        const add = (id: string, suffix: string, em: Date, titulo: string, porque: string) => {
            const key = id + suffix,
                prev = live.get(key)
            live.set(key, {
                chave: prev?.chave ?? `${key}|${+em}`,
                problemaDesde: prev?.problemaDesde ?? em,
                titulo,
                porque,
                ref: { tipo: credentials ? "marketing_config" : "marketing", id, leadId: null, clientId: null },
                filialId: null,
                responsavelId: null,
            })
        }
        const availability = await marketingAvailability(companyId, now)
        if (availability.impedimento) return [...live.values()]
        if (credentials) {
            for (const g of await MarketingGoogleConnection.find({ companyId }, "situacao updatedAt rotulo").lean()) {
                if (g.situacao === "reconectar")
                    add(String(g._id), "", g.updatedAt, "Google Ads: reconexão necessária", `Reconecte ${g.rotulo} para retomar os envios.`)
                if (g.situacao === "ativa") live.delete(String(g._id))
            }
            const where = { companyId },
                fields = "atencao nome verificacao credencialEm"
            for (const c of [
                ...(await MarketingMetaWebConnection.find(where, fields).lean()),
                ...(await MarketingMetaWhatsAppConnection.find(where, fields).lean()),
            ]) {
                if (
                    c.atencao &&
                    c.verificacao?.aprovada &&
                    c.verificacao.em < c.atencao.em &&
                    c.verificacao.em > (live.get(String(c._id))?.problemaDesde ?? now)
                )
                    live.delete(String(c._id))
                if (c.atencao && c.atencao.codigo !== "associacao_invalida")
                    add(
                        String(c._id),
                        "",
                        c.atencao.em,
                        "Meta: credencial recusada",
                        `${c.nome}: ${c.atencao.codigo === "permissao_negada" ? "revise as permissões e reconecte" : "reconecte e verifique o vínculo"}.`,
                    )
                else if (!c.atencao && c.verificacao?.aprovada && c.verificacao.em >= c.credencialEm) live.delete(String(c._id))
            }
            return [...live.values()]
        }
        const weekly = tipo === "marketing_queda",
            start = +lastWeek(now),
            policy = await getRetentionPolicy()
        const rows = await Deliveries.find({
            companyId: company,
            modo: "transmissao",
            $or: [{ conexaoId: { $ne: null } }, { "google.mapeamentoId": { $exists: true } }],
        }).lean<IMarketingConversionDelivery[]>()
        const facts = await MarketingConversion.find(
            {
                companyId: company,
                vigente: true,
                consolidadaEm: null,
                _id: { $in: rows.map((r) => r.conversionId) },
                $and: activeConditions(policy, "retencaoJornada", CONVERSION_PATHS, now),
            },
            "acontecimento revisao",
        ).lean()
        const index = new Map(facts.map((r) => [String(r._id), r])),
            proofs = await evidence(rows, policy, now)
        const events = rows.flatMap((r) => {
            const fact = index.get(String(r.conversionId)),
                proof = proofs.get(String(r._id)),
                id = destination(r)
            if (!fact || r.revisao !== fact.revisao || !proof?.em || (!proof.aceito && !proof.falhou) || !Types.ObjectId.isValid(id)) return []
            return [
                {
                    id: String(r.conversionId),
                    destino: id,
                    etapa: fact.acontecimento,
                    em: Date.parse(proof.em),
                    aceito: proof.aceito,
                    config: r.google ? r.google.configuracao : (r.revisaoMetaEnviada ?? null),
                    plataforma: r.google ? "Google Ads" : "Meta",
                },
            ]
        })
        for (const [key, list] of group(events, (r) => r.destino + (weekly ? `:${r.etapa}` : ""))) {
            const unique = [...group(list, (r) => r.id)].map(([, v]) => v.find((r) => r.aceito) ?? v[0]),
                ref = list[0]
            if (!weekly) {
                const { ultimo, falhas } = streak(unique)
                if (ultimo && ultimo >= +(live.get(key)?.problemaDesde ?? 0)) live.delete(key)
                if (falhas.length >= prazo)
                    add(
                        ref.destino,
                        "",
                        new Date(falhas.at(-1)!.em),
                        `${ref.plataforma}: falhas consecutivas`,
                        `${falhas.length} marcos distintos sem aceite. Confira as recusas no diagnóstico.`,
                    )
            } else {
                if (
                    !availability.ativadoEm ||
                    +availability.ativadoEm > start - 7 * day ||
                    +now - Math.min(policy.prazos.retencaoJornada, policy.prazos.retencaoEvidencias) * day > start - 7 * day
                )
                    continue
                const result = decline(unique, start, Number(config ?? 30), prazo)
                if (!result) continue
                if (result.queda)
                    add(
                        ref.destino,
                        `:${ref.etapa}`,
                        new Date(start),
                        `${ref.plataforma}: queda no aceite`,
                        `${FACT_LABELS[ref.etapa]}: de ${result.antes.toFixed(1)}% para ${result.depois.toFixed(1)}% nas duas últimas semanas encerradas.`,
                    )
                else live.delete(key)
            }
        }
        return [...live.values()]
    }
