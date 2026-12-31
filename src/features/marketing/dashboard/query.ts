import { SEND_WARNINGS, SEND_REASONS } from "../google-ads/constants"
import { META_WINDOW_DAYS, SEND_REASON_LABELS } from "../conversions/destinations/meta/constants"
import { Types } from "mongoose"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { Appointment } from "@/lib/db/models/Appointment"
import { Branch } from "@/lib/db/models/Branch"
import { Region } from "@/lib/db/models/Region"
import { Client } from "@/lib/db/models/Client"
import { Contact } from "@/lib/db/models/Contact"
import { Quote } from "@/lib/db/models/Quote"
import { FunnelColumn } from "@/lib/db/models/FunnelColumn"
import { MarketingConversion, type IMarketingConversion } from "@/lib/db/models/MarketingConversion"
import { MarketingConversionDelivery, type IMarketingConversionDelivery } from "@/lib/db/models/MarketingConversionDelivery"
import { MarketingInteraction } from "@/lib/db/models/MarketingInteraction"
import { MarketingGoogleMapping } from "@/lib/db/models/MarketingGoogleMapping"
import { MarketingMetaWebConnection } from "@/lib/db/models/MarketingMetaWebConnection"
import { MarketingMetaWhatsAppConnection } from "@/lib/db/models/MarketingMetaWhatsAppConnection"
import { memberNames } from "@/features/users/services/company-members"
import { leadScopeFilter } from "@/features/funnel/services/lead-access"
import { agendaItemFilter } from "@/features/agenda/services/agenda-access"
import { assertMarketing } from "../services/access"
import { loadMarketingSettings } from "../services/settings-service"
import { getRetentionPolicy, CONVERSION_PATHS } from "../services/policy-service"
import { visibleInteractions, originBadge } from "../services/journey-query"
import { activeConditions, isExpired } from "../utils/expiration"
import { summarizeJourney } from "../utils/origin"
import { ORIGIN_LABELS } from "../constants"
import { SALE_STAGE } from "@/features/funnel/board"
import { CONVERSION_CURRENCY, FACT_LABELS, IMPEDIMENT_LABELS } from "../conversions/constants"
import { marketingAvailability } from "../conversions/services/availability"
import { listEvents } from "../conversions/services/event-definition-service"
import { attendance } from "./unattended"
import { group, totals, matches } from "./indicators"
import { evidence, destination, retryable } from "./evidence"
import { localDay, interval, type Filters } from "./schemas"

export async function guard(ctx: CompanyContext, now: Date) {
    assertMarketing(ctx, "marketing.view")
    assertMarketing(ctx, "funnel.view")
    const available = await marketingAvailability(ctx.companyId, now)
    if (available.impedimento) throw new DomainError(409, IMPEDIMENT_LABELS[available.impedimento], available.impedimento)
    return available
}
export async function batchFacts(companyId: Types.ObjectId, leads: ILead[], now: Date, ctx?: CompanyContext) {
    const policy = await getRetentionPolicy(),
        leadId = { $in: leads.map((l) => l._id) }
    const docs = await MarketingConversion.find(
        { companyId, leadId, consolidadaEm: null, ocorridaEm: { $lte: now }, $and: activeConditions(policy, "retencaoJornada", CONVERSION_PATHS, now) },
        "leadId eventos acontecimento quoteId moeda vigente appointmentId ocorridaEm revisao situacao impedimentos autorizacoes",
    ).lean<IMarketingConversion[]>()
    const allowed =
        ctx && !ctx.can("agenda.own")
            ? []
            : await Appointment.distinct("_id", {
                  $and: [
                      ctx ? await agendaItemFilter(ctx) : { companyId },
                      { companyId, _id: { $in: docs.flatMap((d) => (d.appointmentId ? [d.appointmentId] : [])) } },
                  ],
              })
    const appointments = new Set(allowed.map(String))
    const facts = docs.filter((d) => !d.appointmentId || appointments.has(String(d.appointmentId)))
    const [quotes, deliveries, scheduled] = await Promise.all([
        Quote.find({ companyId, leadId, status: "aceita", $or: [{ aceitaEm: { $lte: now } }, { aceitaEm: null }] }, "total leadId moeda aceitaEm")
            .sort({ aceitaEm: -1 })
            .lean(),
        MarketingConversionDelivery.find({ companyId, conversionId: { $in: facts.map((d) => d._id) } }).lean<IMarketingConversionDelivery[]>(),
        Appointment.distinct("_id", { companyId, _id: { $in: allowed }, status: "agendado" }),
    ])
    const saleQuotes = new Map(quotes.map((q) => [String(q._id), String(q.leadId)]))
    const converted = new Set(leads.filter((l) => l.etapa === SALE_STAGE).map((l) => String(l._id)))
    for (const fact of facts)
        if (fact.acontecimento === "venda" && (!converted.has(String(fact.leadId)) || saleQuotes.get(String(fact.quoteId)) !== String(fact.leadId)))
            fact.vigente = false
    const proofs = await evidence(deliveries, policy, now)
    const active = new Set(scheduled.map(String))
    for (const fact of facts) {
        if (fact.appointmentId && !active.has(String(fact.appointmentId))) fact.vigente = false
        if (
            fact.autorizacoes?.some((a) =>
                isExpired(policy, "validadeAutorizacao", { marco: a.manifestadaEm, venceEm: a.validaAte, versao: a.politicaVersao }, now),
            )
        )
            fact.impedimentos = [...new Set([...fact.impedimentos, "autorizacao_expirada" as const])]
    }
    return { facts, quotes, deliveries, proofs }
}
export async function catalog(companyId: Types.ObjectId) {
    const [web, wa, google] = await Promise.all([
        MarketingMetaWebConnection.find({ companyId }, "nome").lean(),
        MarketingMetaWhatsAppConnection.find({ companyId }, "nome").lean(),
        MarketingGoogleMapping.find({ companyId }, "contaNome acaoNome janelaDias configuracao").lean(),
    ])
    const windows = new Map(google.map((g) => [String(g._id), { days: g.janelaDias, version: g.configuracao }]))
    const names = new Map([...web, ...wa, ...google.map((g) => ({ ...g, nome: `${g.contaNome} › ${g.acaoNome}` }))].map((r) => [String(r._id), r.nome]))
    return { names, windows }
}
export async function environment(ctx: CompanyContext, now: Date) {
    const available = await guard(ctx, now),
        companyId = new Types.ObjectId(ctx.companyId)
    const [settings, policy, events, owners, branches, regions, columns, { names, windows }] = await Promise.all([
        loadMarketingSettings(ctx.companyId),
        getRetentionPolicy(),
        listEvents(ctx),
        memberNames(ctx.companyId),
        Branch.find({ companyId }, "nome regionalId").lean(),
        Region.find({ companyId }, "nome").lean(),
        FunnelColumn.find({ companyId }, "nome key").lean(),
        catalog(companyId),
    ])
    const selected = (key: "qualificados" | "demonstracoes") =>
        (settings.indicadores?.[key] ?? []).filter((id) =>
            events.eventos.some(
                (e) => e.id === id && e.situacao === "ativo" && e.referenciaNome && e.acontecimento === (key === "qualificados" ? "entrada_coluna" : "compromisso"),
            ),
        )
    const q = selected("qualificados"),
        d = selected("demonstracoes")
    return {
        available,
        companyId,
        policy,
        owners,
        branches,
        regions,
        columns,
        names,
        windows,
        q,
        d,
        coverage: {
            qualificados: !!q.length,
            demonstracoesConfiguradas: !!d.length,
            demonstracoes: !!d.length && ctx.can("agenda.own"),
            valores: ctx.can("quotes.view"),
            atendimento: ctx.can("conversations.view"),
        },
        revisar: q.length !== (settings.indicadores?.qualificados.length ?? 0) || d.length !== (settings.indicadores?.demonstracoes.length ?? 0),
    }
}
type Env = Awaited<ReturnType<typeof environment>>
const filtersDelivery = (f: Filters) => !!(f.etapa || f.plataforma || f.canal || f.destino || f.evento || f.modo || f.situacao || f.motivo || f.recuperavel)
async function rowsOf(ctx: CompanyContext, env: Env, leads: ILead[], f: Filters, now: Date) {
    const { companyId, available, policy, owners, branches, regions, columns, names, coverage, q, d } = env
    const ids = leads.map((l) => l._id)
    const scoped = async (key: "quotes.view" | "marketing.manage_sends") =>
        new Set(ctx.can(key) ? (await Lead.distinct("_id", { $and: [await leadScopeFilter(ctx, key), { companyId, _id: { $in: ids } }] })).map(String) : [])
    const [{ facts, deliveries, quotes, proofs }, interactions, replies, clients, contacts, values, manage] = await Promise.all([
        batchFacts(companyId, leads, now, ctx),
        available.finalidades.includes("atribuicao")
            ? MarketingInteraction.find(
                  { companyId, leadId: { $in: ids }, ocorridaEm: { $lte: now }, $and: visibleInteractions(policy, now) },
                  "leadId ocorridaEm classificacao natureza campanha",
              ).lean()
            : [],
        attendance(ctx, leads, now),
        Client.find({ companyId, _id: { $in: leads.map((l) => l.clientId) } }, "razaoSocial nomeFantasia").lean(),
        Contact.find({ companyId, _id: { $in: leads.map((l) => l.contactId) } }, "nome").lean(),
        scoped("quotes.view"),
        scoped("marketing.manage_sends"),
    ])
    const journeys = group(interactions, (i) => String(i.leadId)),
        byLead = group(facts, (r) => String(r.leadId)),
        byFact = group(deliveries, (r) => String(r.conversionId))
    const targeted = filtersDelivery(f)
    return leads.flatMap((l) => {
        const id = String(l._id),
            branch = branches.find((b) => String(b._id) === String(l.filialId)),
            regional = String(branch?.regionalId ?? ""),
            filial = String(l.filialId ?? ""),
            responsavel = String(l.responsavelId ?? "")
        const journey = summarizeJourney((journeys.get(id) ?? []).map((i) => ({ ...i, id: String(i._id) })))
        const source = journey[f.criterio] ?? journey.aquisicao
        const origem =
            source?.classificacao ??
            (available.finalidades.includes("atribuicao") ? (originBadge(l, policy, now)?.classificacao ?? "desconhecida") : "restrita")
        const campanha = source?.campanha ? (source.campanha.id ?? `nome:${source.campanha.nome}`) : ""
        if (
            (f.origem && f.origem !== origem) ||
            (f.campanha && f.campanha !== campanha) ||
            (f.regional && f.regional !== regional) ||
            (f.filial && f.filial !== filial) ||
            (f.responsavel && f.responsavel !== responsavel)
        )
            return []
        const client = clients.find((c) => String(c._id) === String(l.clientId)),
            nome = client?.nomeFantasia || client?.razaoSocial || contacts.find((c) => String(c._id) === String(l.contactId))?.nome || "Oportunidade sem nome"
        const envios = (byLead.get(id) ?? []).flatMap((fact) => {
            const rows = byFact.get(String(fact._id)) ?? []
            return (rows.length ? rows : [null]).flatMap((row) => {
                const destino = row ? destination(row) : "local",
                    plataforma = row?.google ? "Google Ads" : row?.conexaoId ? "Meta" : "CRM",
                    canal = row?.google ? "Google Ads" : row?.conexaoId ? (row.canal === "meta_web" ? "Site e CRM" : "WhatsApp") : "Avaliação local"
                const proof = row ? proofs.get(String(row._id)) : undefined,
                    atual = fact.vigente && (!row || row.revisao === fact.revisao)
                const evento = fact.eventos.map((e) => e.nome).join(", ") || FACT_LABELS[fact.acontecimento],
                    situacao = row?.situacao ?? fact.situacao,
                    modo = row?.modo ?? "simulacao"
                const impedimentos = new Set([...(row?.impedimentos ?? []), ...fact.impedimentos])
                const motivos = [...impedimentos].map((i) => IMPEDIMENT_LABELS[i])
                if (row?.google?.motivo) motivos.push(SEND_REASONS[row.google.motivo].texto)
                if (row?.motivo) motivos.push(SEND_REASON_LABELS[row.motivo])
                const window = env.windows.get(destino)
                const janelaDias = row?.conexaoId ? META_WINDOW_DAYS : window && window.version === row?.google?.configuracao ? window.days : null
                const avisos: string[] = (row?.google?.avisos ?? []).map((code) => SEND_WARNINGS[code])
                if (row?.chavePixel === "divergente") avisos.push("O evento ou conjunto de dados do Pixel diverge do envio.")
                if (row?.chavePixel === "ausente") avisos.push("Sem identificador comum com o Pixel.")
                const recuperavel = !!(
                    row &&
                    atual &&
                    manage.has(id) &&
                    retryable(row) &&
                    !proof?.aceito &&
                    situacao !== "incerto" &&
                    !impedimentos.has("autorizacao_expirada") &&
                    !impedimentos.has("autorizacao_encerrada")
                )
                if (
                    (f.etapa && f.etapa !== FACT_LABELS[fact.acontecimento]) ||
                    (f.plataforma && f.plataforma !== plataforma) ||
                    (f.canal && f.canal !== canal) ||
                    (f.destino && f.destino !== destino) ||
                    (f.evento && !fact.eventos.some((e) => e.nome === f.evento) && f.evento !== evento) ||
                    (f.situacao && f.situacao !== situacao) ||
                    (f.modo && f.modo !== modo) ||
                    (f.motivo && !motivos.includes(f.motivo)) ||
                    (f.recuperavel && !recuperavel)
                )
                    return []
                return [
                    {
                        id: String(row?._id ?? fact._id),
                        leadId: id,
                        nome,
                        conversionId: String(fact._id),
                        evento,
                        janelaDias,
                        avisos,
                        etapa: FACT_LABELS[fact.acontecimento],
                        registro: fact.ocorridaEm.toISOString(),
                        destino,
                        vinculo: names.get(destino) ?? (destino === "local" ? "CRM" : "Vínculo indisponível"),
                        plataforma,
                        canal,
                        situacao,
                        modo,
                        motivos,
                        recuperavel,
                        atual,
                        proxima: row?.marketing.estado === "pendente" ? row.marketing.proximaEm?.toISOString() : null,
                        proof,
                    },
                ]
            })
        })
        if (targeted && !envios.length) return []
        const matching = new Set(envios.filter((e) => e.atual).map((e) => e.conversionId))
        const current = (byLead.get(id) ?? []).filter((c) => c.vigente && (!targeted || matching.has(String(c._id))))
        const sale = current.find(
            (c) => c.acontecimento === "venda" && c.quoteId && quotes.some((t) => String(t._id) === String(c.quoteId) && String(t.leadId) === id),
        )
        const quote = l.etapa === SALE_STAGE ? quotes.find((t) => String(t.leadId) === id && (!targeted || String(t._id) === String(sale?.quoteId))) : undefined
        if (f.vendas && !quote) return []
        const selected = (ids: string[], type: string) =>
            current.some((c) => c.acontecimento === type && c.eventos.some((e) => ids.includes(String(e.definitionId))))
        return [
            {
                id,
                nome,
                clientId: l.clientId ? String(l.clientId) : null,
                entrada: l.createdAt!.toISOString(),
                etapa: columns.find((c) => c.key === l.etapa)?.nome ?? "Etapa indisponível",
                responsavel,
                responsavelNome: owners.get(responsavel) ?? "Sem responsável",
                filial,
                filialNome: branch?.nome ?? "",
                regional,
                regionalNome: regions.find((r) => String(r._id) === regional)?.nome ?? "",
                origem,
                origemNome: ORIGIN_LABELS[origem],
                campanha,
                campanhaNome: source?.campanha?.nome || "Campanha sem nome",
                desconhecida: origem === "desconhecida",
                qualificados: coverage.qualificados ? selected(q, "entrada_coluna") : null,
                demonstracoes: coverage.demonstracoes ? selected(d, "compromisso") : null,
                vendas: !!quote,
                ...(quote && values.has(id) ? { receita: { valor: quote.total, moeda: quote.moeda ?? sale?.moeda ?? CONVERSION_CURRENCY } } : {}),
                semAtendimento: !l.emAndamento ? false : replies.has(id) ? !replies.get(id) : null,
                aberto: l.emAndamento,
                envios,
            },
        ]
    })
}
export type Row = Awaited<ReturnType<typeof rowsOf>>[number]
export async function* batches(ctx: CompanyContext, f: Filters, env: Env, now: Date, compare = false) {
    const range = interval(f, now),
        where = {
            $and: [
                await leadScopeFilter(ctx),
                await leadScopeFilter(ctx, "marketing.view"),
                {
                    companyId: env.companyId,
                    createdAt: { $gte: new Date(compare ? range.previous : range.start), $lt: new Date(Math.min(range.end, +now + 1)) },
                },
            ],
        }
    let cursor: Types.ObjectId | undefined
    for (;;) {
        const leads: ILead[] = await Lead.find(
            { ...where, ...(cursor ? { _id: { $lt: cursor } } : {}) },
            "companyId createdAt filialId responsavelId clientId contactId origemMarketing etapa emAndamento",
        )
            .sort({ _id: -1 })
            .limit(200)
            .lean<ILead[]>()
        if (!leads.length) return
        yield await rowsOf(ctx, env, leads, f, now)
        cursor = leads.at(-1)!._id
        if (leads.length < 200) return
    }
}
export type View = "dashboard" | "dashboard/options" | "dashboard/leads" | "diagnostics"
export async function query(ctx: CompanyContext, f: Filters, view: View, now = new Date()) {
    const env = await environment(ctx, now),
        { coverage } = env,
        range = interval(f, now),
        rows: Row[] = [],
        previousEnd = range.previous + Math.min(range.end - range.start, +now + 1 - range.start)
    let previousLeads = 0
    const start = (f.page - 1) * 25
    const envios: Row["envios"] = []
    const leads: Array<Omit<Row, "envios"> & { envios: Pick<Row["envios"][number], "canal" | "situacao">[] }> = []
    const summary = new Map<string, Pick<Row["envios"][number], "modo" | "situacao"> & { total: number }>()
    const destinations = {
        plataforma: new Map<string, string>(),
        canal: new Map<string, string>(),
        evento: new Map<string, string>(),
        destino: new Map<string, string>(),
        motivo: new Map<string, string>(),
    }
    let itemCount = 0,
        logCount = 0
    // Guardar tentativas e detalhes apenas da página solicitada.
    for await (const batch of batches(ctx, f, env, now, view === "dashboard" && !f.vendas && !filtersDelivery(f))) {
        for (const r of batch) {
            if (Date.parse(r.entrada) < range.start) {
                if (Date.parse(r.entrada) < previousEnd) previousLeads++
                continue
            }
            rows.push({ ...r, envios: [] })
            if (matches(r, f.indicador)) {
                if (view === "dashboard/leads" && itemCount >= start && leads.length < 25) {
                    leads.push({ ...r, envios: r.envios.map(({ canal, situacao }) => ({ canal, situacao })) })
                }
                itemCount++
            }
            for (const entry of r.envios) {
                if (view === "diagnostics" && logCount >= start && envios.length < 25) envios.push(entry)
                logCount++
                const { modo, situacao } = entry,
                    key = `${modo}:${situacao}`
                summary.set(key, { modo, situacao, total: (summary.get(key)?.total ?? 0) + 1 })
                for (const k of ["plataforma", "canal", "evento"] as const) destinations[k].set(entry[k], entry[k])
                destinations.destino.set(entry.destino, entry.vinculo)
                for (const m of entry.motivos) destinations.motivo.set(m, m)
            }
        }
    }
    const base = {
        parcial:
            !range.start ||
            !env.available.ativadoEm ||
            range.start < +env.available.ativadoEm ||
            range.start < +now - env.policy.prazos.retencaoJornada * 86400000,
        corte: now.toISOString(),
        periodo: f.periodo,
        inicio: range.start ? localDay(new Date(range.start)) : null,
        fim: localDay(new Date(range.end - 1)),
        page: f.page,
        limit: 25,
        coverage,
        revisar: env.revisar,
    }
    const options = (pairs: string[][]) =>
        Array.from(new Map(pairs.filter(([id]) => !!id).map(([id, label]) => [id, label])), ([id, label]) => ({ id, label })).sort((a, b) =>
            a.label.localeCompare(b.label, "pt-BR"),
        )
    const choices = {
        ...Object.fromEntries(
            (["origem", "campanha", "regional", "filial", "responsavel"] as const).map((k) => [k, options(rows.map((r) => [r[k], r[`${k}Nome`]]))]),
        ),
        ...Object.fromEntries(Object.entries(destinations).map(([k, values]) => [k, options([...values])])),
    }
    const compare = (key: "origem" | "campanha") =>
        [
            ...group(
                rows.filter((r) => r[key]),
                (r) => r[key],
            ),
        ].map(([id, list]) => ({ id, nome: list[0][`${key}Nome`], ...totals(list, coverage) }))
    return {
        ...base,
        options: choices,
        totais: totals(rows, coverage),
        anterior: previousLeads ? { leads: previousLeads } : null,
        origens: view === "dashboard" ? compare("origem") : [],
        campanhas: view === "dashboard" ? compare("campanha") : [],
        evolucao:
            view === "dashboard"
                ? [...group(rows, (r) => localDay(new Date(r.entrada)))]
                      .map(([dia, list]) => ({ dia, leads: list.length, vendas: list.filter((r) => r.vendas).length }))
                      .sort((a, b) => a.dia.localeCompare(b.dia))
                : [],
        total: view === "diagnostics" ? logCount : itemCount,
        leads,
        envios,
        resumo: [...summary.values()],
    }
}
export type Report = Awaited<ReturnType<typeof query>>
