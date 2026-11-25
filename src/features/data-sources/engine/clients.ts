import { Types, type AnyBulkWriteOperation } from "mongoose"
import { Branch } from "@/lib/db/models/Branch"
import { Client } from "@/lib/db/models/Client"
import { Contact } from "@/lib/db/models/Contact"
import { Lead } from "@/lib/db/models/Lead"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import { companyBranchChannel } from "@/lib/pusher/channel-names"
import { UF_LIST } from "@/features/companies/schemas"
import { documentKind, normalizeDocument } from "@/features/clients/utils/document"
import { normalizeLandline, normalizePhone } from "@/features/clients/utils/phone"
import { buildClientSearch } from "@/features/clients/utils/search"
import { bolsaoTransition } from "@/features/clients/utils/client-bolsao"
import { bolsaoSet, readBolsaoMark } from "@/features/clients/services/client-bolsao-mark"
import { z } from "zod"
import { externalClientSchema, type ExternalClientData } from "../schemas"
import { markSyncFailure, markSyncSuccess, type SourceRef } from "../services/data-source-service"
import { assertCanAdd, notifyTotalChanged, PlanLimitError } from "@/features/company-plan/services/plan-limits"
import { scheduleImportanceRecalc } from "@/features/client-importance/services/importance-service"
import { ignoreTracker, itemCode, type IgnoredItem } from "./result"
import { changedCustomFields, planSourceListOptions, saveSourceListOptions, sourceCustomFields, sourceFieldValues } from "./custom-fields"
import type { CustomFieldValues } from "@/features/custom-fields/types"

/**
 * Motor de clientes: grava clientes e contatos no formato do CRM vindos de QUALQUER fonte
 * de uma empresa. As regras moram aqui, uma vez só:
 *
 * - Cliente pelo DOCUMENTO na empresa (casa com o que veio de cadastro ou planilha, que é adotado).
 * - Campos da fonte (razão social, fantasia, cidade, UF, e-mail, endereço, filial, última compra)
 *   são sobrescritos; opt-out, memórias, leads e conversas nunca são tocados.
 * - Filial pelo código da filial no CRM. Empresa sem filiais: cliente sem filial.
 * - Vendedor: NUNCA vem da fonte (issue #86) — o dono é definido só no CRM; `vendedorEmail` é ignorado.
 *   Cliente novo, ou sem dono e sem marca, entra no Bolsão ("Nunca teve dono").
 * - Contato da fonte (`origem: "fonte"`, `fonteId`): com celular (WhatsApp), o contato desse celular, com o fixo
 *   junto; só com fixo, o contato da fonte sem celular. O primeiro contato do cliente vira principal.
 * - Campo OMITIDO no item mantém o valor atual (a API de entrada pode mandar só o que mudou); campo
 *   enviado como `null` limpa.
 */

export interface ClientSyncResult {
    companyId: string
    recebidos: number
    criados: number
    /** Clientes que já existiam e tiveram algum campo da fonte alterado (o resto só foi conferido). */
    atualizados: number
    contatosNovos: number
    /** Itens descartados, por motivo (documento inválido, filial sem vínculo, dados inválidos). */
    ignorados: Record<string, number>
    /** Os primeiros itens descartados, com a posição no lote (resposta da API de entrada). */
    detalhes: IgnoredItem[]
    /** Clientes do lote sem vendedor dono (no Bolsão). */
    semVendedor: number
    incremental: boolean
}

interface ExternalContact {
    celular: string | null
    telefone: string | null
    nome: string
}

const UFS = new Set<string>(UF_LIST)
const emailSchema = z.string().email()

function clean(value: string | null | undefined): string {
    return (value ?? "").trim().replace(/\s+/g, " ")
}

/** E-mail do cadastro: só se for um endereço válido (a fonte pode aceitar qualquer texto). */
function clientEmail(value: string | null | undefined): string | null {
    const email = clean(value).toLowerCase()
    return emailSchema.safeParse(email).success ? email : null
}

function clientAddress(endereco: ExternalClientData["endereco"]) {
    const logradouro = clean(endereco?.logradouro)
    if (!logradouro) return null
    const cep = clean(endereco?.cep).replace(/\D/g, "").padStart(8, "0")
    return { logradouro, complemento: clean(endereco?.complemento), bairro: clean(endereco?.bairro), cep: /^0{8}$/.test(cep) || cep.length !== 8 ? "" : cep }
}

/** Campos da fonte no cliente: só conta como atualizado quando algum deles muda. */
const TRACKED_FIELDS = ["razaoSocial", "nomeFantasia", "cidade", "uf", "email", "filialId", "vendedorId", "ultimaCompraEm", "totalCompra12m"] as const

const comparable = (value: unknown) => (value instanceof Date ? String(value.getTime()) : value === null || value === undefined || value === "" ? "" : String(value))
const addressKey = (value: unknown) => {
    const address = value as Record<string, unknown> | null | undefined
    return address ? ["logradouro", "complemento", "bairro", "cep"].map((key) => comparable(address[key])).join("|") : ""
}

/** O `$set` muda algo do cliente atual? (campos omitidos pela fonte não entram no `$set`). */
function clientChanged(current: Record<string, unknown>, $set: Record<string, unknown>): boolean {
    if (TRACKED_FIELDS.some((field) => field in $set && comparable($set[field]) !== comparable(current[field]))) return true
    if ("endereco" in $set && addressKey($set.endereco) !== addressKey(current.endereco)) return true
    const before = current.externo as { fonteId?: unknown; codigo?: unknown } | null | undefined
    const after = $set.externo as { fonteId: unknown; codigo: unknown }
    return comparable(before?.fonteId) !== comparable(after.fonteId) || comparable(before?.codigo) !== comparable(after.codigo)
}

/** Celular só se for de WhatsApp; fixo sem o 9. O primeiro contato com algum número é o da fonte. */
function firstContact(item: ExternalClientData, razaoSocial: string): ExternalContact | null {
    for (const contact of item.contatos) {
        const mobile = normalizePhone(contact.celular)
        const celular = mobile.whatsappValido ? mobile.e164 : null
        const telefone = normalizeLandline(contact.telefone)
        if (celular || telefone) return { celular, telefone, nome: clean(contact.nome) || razaoSocial }
    }
    return null
}

export interface ApplyClientsInput {
    companyId: string
    source: SourceRef
    items: unknown[]
    now: Date
    /** Data do incremental (`AAAA-MM-DD`), só para o registro; `null` = carga completa. */
    desde: string | null
    /** Prefixo do token da API de entrada que enviou (registro na auditoria). */
    token?: string
}

async function assertSourceBatchFitsPlan(companyId: string, source: SourceRef, novos: number, now: Date): Promise<void> {
    try {
        await assertCanAdd(companyId, "clientes", novos, { batch: true })
    } catch (error) {
        if (error instanceof PlanLimitError) {
            await markSyncFailure(source.id, "clientes", now, error.message)
            loggerFor({ companyId }).warn({ fonte: source.conector, novos, ...error.limit }, "[fontes] Sincronização de clientes bloqueada pelo limite do plano")
        }
        throw error
    }
}

export async function applyExternalClients({ companyId, source, items, now, desde, token }: ApplyClientsInput): Promise<ClientSyncResult> {
    const tracker = ignoreTracker()
    const result: ClientSyncResult = { companyId, recebidos: items.length, criados: 0, atualizados: 0, contatosNovos: 0, ignorados: tracker.ignorados, detalhes: tracker.detalhes, semVendedor: 0, incremental: Boolean(desde) }

    const fonteId = new Types.ObjectId(source.id)
    const branches = await Branch.find({ companyId }).select("_id codigo").lean()
    const branchByCrmCode = new Map(branches.map((branch) => [branch.codigo.toUpperCase(), String(branch._id)]))
    const resolveBranch = (code: string | null | undefined) => (code ? (branchByCrmCode.get(code.trim().toUpperCase()) ?? null) : null)

    // Campos personalizados (API de entrada): só quando algum item manda `campos`.
    const withFields = items.some((raw) => raw !== null && typeof raw === "object" && (raw as { campos?: unknown }).campos !== undefined)
    // Opções novas das listas: calculadas agora (para validar o lote) e gravadas só depois do limite do plano (ZC-12).
    const optionsPlan = withFields
        ? planSourceListOptions(await sourceCustomFields(companyId), items.map((raw) => ((raw as { campos?: unknown })?.campos ?? {}) as Record<string, unknown>).filter((campos) => campos && typeof campos === "object"))
        : { defs: [], added: [] }
    const fieldDefs = optionsPlan.defs
    const fieldValues = new Map<string, CustomFieldValues>()

    const parsed: Array<{ item: ExternalClientData; documento: string; indice: number }> = []
    items.forEach((raw, indice) => {
        const item = externalClientSchema.safeParse(raw)
        if (!item.success) return tracker.ignore("dados inválidos", indice, itemCode(raw, "codigoExterno"))
        const documento = normalizeDocument(item.data.documento)
        if (!documento) return tracker.ignore("documento inválido", indice, item.data.codigoExterno)
        if (item.data.campos !== undefined) {
            const checked = sourceFieldValues(fieldDefs, item.data.campos)
            if ("motivo" in checked) return tracker.ignore(checked.motivo, indice, item.data.codigoExterno)
            fieldValues.set(documento, checked.values)
        }
        parsed.push({ item: item.data, documento, indice })
    })

    const existing = new Map(
        (await Client.find({ companyId, documento: { $in: parsed.map((row) => row.documento) } }).select("_id documento razaoSocial nomeFantasia cidade uf email endereco ultimaCompraEm totalCompra12m filialId filialHistorico vendedorId externo campos bolsao").lean()).map((client) => [client.documento, client]),
    )

    const companyOid = new Types.ObjectId(companyId)
    const audit = { updatedBy: SYSTEM_USER, updatedAt: now }
    const clientOps: AnyBulkWriteOperation[] = []
    const contactsByDoc = new Map<string, ExternalContact>()
    const filialByDoc = new Map<string, string>()
    const movedDocs = new Set<string>()

    for (const { item, documento, indice } of parsed) {
        const current = existing.get(documento)
        // Filial omitida num cliente que já existe, ou trocada à mão no CRM (vale sobre a fonte): fica a atual.
        const keepBranch = current && (item.filial === undefined || (current.filialHistorico?.length ?? 0) > 0)
        const filialId = keepBranch ? (current.filialId ? String(current.filialId) : null) : resolveBranch(item.filial)
        if (!filialId && branches.length > 0) {
            const motivo = !item.filial ? "informe a filial" : "filial inexistente no CRM"
            tracker.ignore(motivo, indice, item.codigoExterno)
            continue
        }
        const given = (field: keyof ExternalClientData) => item[field] !== undefined
        const razaoSocial = given("razaoSocial") || !current ? clean(item.razaoSocial) || documento : current.razaoSocial
        const cidade = given("cidade") || !current ? clean(item.cidade) : (current.cidade ?? "")
        const nomeFantasia = documentKind(documento) === "cpf" ? null : given("nomeFantasia") || !current ? clean(item.nomeFantasia) || null : (current.nomeFantasia ?? null)

        const $set: Record<string, unknown> = {
            razaoSocial,
            nomeFantasia,
            cidade,
            filialId: filialId ? new Types.ObjectId(filialId) : null,
            busca: buildClientSearch({ razaoSocial, nomeFantasia, documento, cidade }),
            ...audit,
        }
        if (given("uf") || !current) $set.uf = UFS.has(clean(item.uf).toUpperCase()) ? clean(item.uf).toUpperCase() : ""
        if (given("email") || !current) $set.email = clientEmail(item.email)
        if (given("endereco") || !current) $set.endereco = clientAddress(item.endereco)
        // A fonte que não informa a última compra não apaga a que já existe.
        if (given("ultimaCompra")) $set.ultimaCompraEm = item.ultimaCompra
        // Faturamento de 12 meses (API de entrada, issue #87): base da Importância; omitido mantém, `null` limpa.
        if (given("faturamento12m")) $set.totalCompra12m = item.faturamento12m === null || item.faturamento12m === undefined ? null : Math.round(item.faturamento12m * 100) / 100

        // O dono é só do CRM: a fonte nunca grava o vendedor. Cliente novo nasce no Bolsão; quem está sem dono
        // e sem marca ganha a marca ("Nunca teve dono").
        if (!current) {
            $set.vendedorId = null
            Object.assign($set, bolsaoSet(bolsaoTransition({ before: undefined, after: null, current: null, motivo: "nunca_teve_dono", now })))
        } else if (!current.vendedorId) {
            Object.assign($set, bolsaoSet(bolsaoTransition({ before: null, after: null, current: readBolsaoMark(current.bolsao), motivo: "nunca_teve_dono", now })))
        }
        if (!current?.vendedorId) result.semVendedor++
        // Campos personalizados: só os que mudaram (`campos.{chave}`).
        const fieldSet = fieldValues.has(documento) ? changedCustomFields((current?.campos ?? null) as CustomFieldValues | null, fieldValues.get(documento)!) : {}
        Object.assign($set, fieldSet)
        // Objeto inteiro: cliente do cadastro tem `externo: null` e um $set com ponto falharia.
        $set.externo = { fonteId, codigo: item.codigoExterno, sincronizadoEm: now }
        clientOps.push({
            updateOne: {
                filter: { companyId: companyOid, documento },
                update: { $set, $setOnInsert: { createdBy: SYSTEM_USER, createdAt: now, optOut: null } },
                upsert: true,
            },
        })
        // A fonte reenvia o mesmo cliente a cada incremental (margem do D-1): sem mudança, só foi conferido.
        if (!current) result.criados++
        else if (clientChanged(current as unknown as Record<string, unknown>, $set) || Object.keys(fieldSet).length > 0) result.atualizados++
        filialByDoc.set(documento, filialId ?? "")
        if (current && String(current.filialId ?? "") !== (filialId ?? "")) movedDocs.add(documento)

        const contact = firstContact(item, razaoSocial)
        if (contact) contactsByDoc.set(documento, contact)
    }

    // Limite de clientes do plano (ZC-12): lote com clientes novos acima do saldo é recusado inteiro, inclusive as
    // atualizações; fica no log da fonte até o consumo ou o plano mudar.
    if (result.criados > 0) await assertSourceBatchFitsPlan(companyId, source, result.criados, now)
    await saveSourceListOptions(companyId, optionsPlan)
    if (clientOps.length) await Client.bulkWrite(clientOps as never, { ordered: false })
    result.contatosNovos = await upsertContacts(companyOid, fonteId, contactsByDoc, filialByDoc, movedDocs, now)

    await markSyncSuccess(source.id, "clientes", now)
    await recordAudit({
        companyId,
        userId: SYSTEM_USER,
        entidade: "SincronizacaoFonte",
        entidadeId: "clientes",
        acao: "IMPORTAR",
        depois: { ...result, companyId: undefined, detalhes: undefined, fonte: source.nome, conector: source.conector, desde, token },
    })
    loggerFor({ companyId }).info({ ...result, detalhes: result.detalhes.length, fonte: source.conector, desde }, "[fontes] Clientes sincronizados")
    if (result.criados > 0) notifyTotalChanged(companyId, "clientes")
    // `-all` e o canal de cada filial afetada: quem tem escopo de filial também atualiza a lista.
    await publishCompanyEvent({
        companyId,
        filialId: null,
        event: "clients-synced",
        payload: { criados: result.criados, atualizados: result.atualizados },
        extraChannels: [...new Set(filialByDoc.values())].filter(Boolean).map((filialId) => companyBranchChannel(companyId, filialId)),
    })
    // Importância do cliente (issue #87).
    scheduleImportanceRecalc(companyId)
    return result
}

/**
 * Contato pelo celular no cliente (ou o da fonte sem celular, quando só há fixo); os contatos de
 * cliente que mudou de filial acompanham a filial. Quando a fonte passa a ter celular, o contato da
 * fonte que só tinha fixo GANHA o celular; se o celular já é de outro contato, o só-fixo some (ele
 * não tem conversa nem campanha — sem WhatsApp — e só é apagado se nenhum lead o usa), passando
 * adiante a marca de principal.
 * ponytail: um contato da fonte por cliente (o primeiro com número); contato não identificado
 * (inbound) com o mesmo celular não é fundido aqui. Rever quando a API de entrada mandar vários.
 */
async function upsertContacts(
    companyId: Types.ObjectId,
    fonteId: Types.ObjectId,
    contacts: Map<string, ExternalContact>,
    filialByDoc: Map<string, string>,
    movedDocs: Set<string>,
    now: Date,
): Promise<number> {
    const clients = await Client.find({ companyId, documento: { $in: [...filialByDoc.keys()] } }).select("_id documento").lean()
    const ids = clients.map((client) => client._id)
    const withPrincipal = new Set((await Contact.distinct("clientId", { companyId, clientId: { $in: ids }, principal: true })).map(String))
    const celulares = [...new Set([...contacts.values()].map((contact) => contact.celular).filter((celular): celular is string => Boolean(celular)))]
    const [fixoOnlyRows, takenRows] = await Promise.all([
        Contact.find({ companyId, clientId: { $in: ids }, origem: "fonte", celular: null }).select("_id clientId principal").lean(),
        celulares.length ? Contact.find({ companyId, clientId: { $in: ids }, celular: { $in: celulares } }).select("clientId celular").lean() : [],
    ])
    const fixoOnly = new Map(fixoOnlyRows.map((row) => [String(row.clientId), row]))
    const taken = new Set(takenRows.map((row) => `${String(row.clientId)}|${row.celular}`))
    const inLead = new Set(fixoOnlyRows.length ? (await Lead.distinct("contactId", { companyId, contactId: { $in: fixoOnlyRows.map((row) => row._id) } })).map(String) : [])
    const ops: AnyBulkWriteOperation[] = []
    for (const client of clients) {
        // Clientes da fonte são buscados pelo documento: todos têm um.
        const documento = client.documento!
        const branchId = filialByDoc.get(documento)
        const filialId = branchId ? new Types.ObjectId(branchId) : null
        if (movedDocs.has(documento)) ops.push({ updateMany: { filter: { companyId, clientId: client._id }, update: { $set: { filialId } } } })
        const contact = contacts.get(documento)
        if (!contact) continue
        // Fixo só entra quando a fonte tem um: não apaga o que alguém cadastrou no contato.
        const phones = { whatsappValido: contact.celular !== null, ...(contact.telefone ? { telefone: contact.telefone } : {}) }
        const lonely = contact.celular ? fixoOnly.get(String(client._id)) : undefined
        if (lonely && !taken.has(`${String(client._id)}|${contact.celular}`)) {
            ops.push({ updateOne: { filter: { _id: lonely._id }, update: { $set: { filialId, celular: contact.celular, ...phones, fonteId, updatedBy: SYSTEM_USER, updatedAt: now } } } })
            continue
        }
        if (lonely && !inLead.has(String(lonely._id))) {
            ops.push({ deleteOne: { filter: { _id: lonely._id } } })
            if (lonely.principal) ops.push({ updateOne: { filter: { companyId, clientId: client._id, celular: contact.celular }, update: { $set: { principal: true } } } })
        }
        ops.push({
            updateOne: {
                filter: contact.celular ? { companyId, clientId: client._id, celular: contact.celular } : { companyId, clientId: client._id, celular: null, origem: "fonte" },
                update: {
                    // O só-fixo da fonte é adotado pela fonte nova; o de celular guarda a fonte que o criou.
                    $set: { filialId, ...phones, ...(contact.celular ? {} : { fonteId }), updatedBy: SYSTEM_USER, updatedAt: now },
                    $setOnInsert: { nome: contact.nome.slice(0, 120), cargo: "", origem: "fonte", ...(contact.celular ? { fonteId } : {}), principal: !withPrincipal.has(String(client._id)), createdBy: SYSTEM_USER, createdAt: now },
                },
                upsert: true,
            },
        })
    }
    if (ops.length === 0) return 0
    const written = await Contact.bulkWrite(ops as never, { ordered: false })
    return written.upsertedCount ?? 0
}
