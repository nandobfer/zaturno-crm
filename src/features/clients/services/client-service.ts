import { assertCanAdd, notifyTotalChanged } from "@/features/company-plan/services/plan-limits"
import { Types, type ClientSession } from "mongoose"
import { dbConnect } from "@/lib/db"
import { writeWith, type JoinedWrite } from "@/lib/db/joined-write"
import { inTransaction } from "@/lib/db/transaction"
import { Branch } from "@/lib/db/models/Branch"
import { Client, type IClient } from "@/lib/db/models/Client"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { ClientMemory } from "@/lib/db/models/ClientMemory"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { recordAudit } from "@/lib/audit/record"
import { diffSnapshots } from "@/lib/db/utils/auditSnapshot"
import { DomainError, fieldDomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { getEntitySource, getSyncState } from "@/features/data-sources/services/data-source-service"
import { documentMatchesTipo, documentTipoMessage, type ClientData, type ClientListFiltersQuery, type ClientListQuery, type ClientUpdate } from "../schemas"
import type { ClientAddressDto, ClientDetailDto, ClientListItemDto, ClientListResponse, ContactDto } from "../types"
import { PURCHASE_STATUSES, PURCHASE_TAGS, purchaseTagCondition, purchaseTags, type PurchaseProfile } from "../constants"
import { clientTipoPessoa } from "../utils/document"
import { clientNameIssues, nameFromFantasia, resolveClientName } from "../utils/client-name"
import { normalizePhone } from "../utils/phone"
import { buildClientSearch } from "../utils/search"
import { BOLSAO_SELLER_FILTER, bolsaoTransition } from "../utils/client-bolsao"
import { assertClientPlacement, clientScopeFilter, findScopedClient } from "./client-access"
import { bolsaoSet, readBolsaoMark } from "./client-bolsao-mark"
import { portfolioPush } from "./client-portfolio-store"
import { buildPortfolioPeriods, type PortfolioChange, type PortfolioEvent } from "../utils/client-portfolio-history"
import { toMemoryDto } from "./memory-service"
import { publishClientUpdated, touchesCard } from "./client-events"
import { assertCelularAvailable } from "./contact-phone-owner"
import { clientSearchFilter } from "./client-search"
import { clientPurchaseStatus, getPurchaseRules, purchaseStatusFilter, usesRiskBand, type PurchaseRules } from "./purchase-status-service"
import { getPurchaseProfile } from "./purchase-profile-service"
import { prepareCustomFieldValues } from "@/features/custom-fields/services/custom-field-values"
import { getVisibleCustomFields } from "@/features/custom-fields/services/custom-field-service"
import { decodeFieldFilter, fieldFilterQuery, isActiveFilter } from "@/features/custom-fields/filters"
import type { CustomFieldValues } from "@/features/custom-fields/types"
import { contactConversationIds } from "@/features/conversations/services/conversation-preview"
import { activeClassificador, type LoadedClassificador } from "@/features/classificador/services/settings-store"
import { badgeOf, classFilter, repurchaseFilter } from "@/features/classificador/utils/client-classificador"
import type { ClassificadorClassDto } from "@/features/classificador/types"
import { importanceFilter, importanceOf } from "@/features/client-importance/utils/importance"

/**
 * Clientes da empresa: documento opcional e único por empresa quando existe, filial da empresa,
 * escopo `filial`/`carteira`. Cadastrar cliente NÃO cria lead.
 */

/** `owner`: fonte dona dos clientes; o contato criado por ela tem os telefones travados. */
export function toContactDto(contact: IContact, owner: { id: string; nome: string } | null = null): ContactDto {
    return {
        id: String(contact._id),
        clientId: contact.clientId ? String(contact.clientId) : null,
        nome: contact.nome,
        cargo: contact.cargo ?? "",
        celular: contact.celular ?? null,
        whatsappValido: contact.whatsappValido === true,
        telefone: contact.telefone ?? null,
        principal: contact.principal === true,
        origem: contact.origem ?? "cadastro",
        filialId: contact.filialId ? String(contact.filialId) : null,
        fonte: owner && contact.origem === "fonte" && String(contact.fonteId) === owner.id ? owner.nome : null,
        conversaId: null,
    }
}

export interface NameMaps {
    branches: Map<string, string>
    /** Fonte dona dos clientes da empresa: só ela trava campos (cliente de uma fonte antiga é editável). */
    owner: { id: string; nome: string } | null
    sellers: Map<string, string>
    principals: Map<string, IContact>
    purchase: PurchaseRules
    profile: PurchaseProfile
    /** Classes do Agente Classificador quando ligado (`null` = desligado: sem selo nem filtros). */
    classificador: ClassificadorClassDto[] | null
}

export function toListItem(client: IClient, maps: NameMaps, columns: readonly string[] = []): ClientListItemDto {
    const principal = maps.principals.get(String(client._id))
    const stored = (client.campos ?? {}) as CustomFieldValues
    const situacaoCompra = clientPurchaseStatus(maps.purchase, client.filialId, client.ultimaCompraEm)
    return {
        id: String(client._id),
        campos: Object.fromEntries(columns.filter((chave) => chave in stored).map((chave) => [chave, stored[chave]!])),
        documento: client.documento ?? null,
        razaoSocial: client.razaoSocial,
        razaoSocialDaFantasia: client.razaoSocialDaFantasia === true,
        nomeFantasia: client.nomeFantasia ?? null,
        cidade: client.cidade ?? "",
        uf: client.uf ?? "",
        tipoPessoa: clientTipoPessoa(client),
        filialId: client.filialId ? String(client.filialId) : null,
        filialNome: client.filialId ? (maps.branches.get(String(client.filialId)) ?? null) : null,
        vendedorId: client.vendedorId ? String(client.vendedorId) : null,
        vendedorNome: client.vendedorId ? (maps.sellers.get(String(client.vendedorId)) ?? null) : null,
        optOut: client.optOut ? { em: new Date(client.optOut.em).toISOString(), motivo: client.optOut.motivo } : null,
        contatoPrincipal: principal
            ? { nome: principal.nome, celular: principal.celular ?? null, whatsappValido: principal.whatsappValido === true, telefone: principal.telefone ?? null }
            : null,
        ultimaCompraEm: client.ultimaCompraEm ? new Date(client.ultimaCompraEm).toISOString() : null,
        situacaoCompra,
        tags: purchaseTags(
            { status: situacaoCompra.status, ultimaCompraEm: client.ultimaCompraEm, primeiraCompraEm: client.primeiraCompraEm, frequencia12m: client.frequenciaCompra12mDias, frequencia24m: client.frequenciaCompra24mDias },
            maps.profile,
        ),
        externo:
            client.externo && maps.owner && String(client.externo.fonteId) === maps.owner.id
                ? { fonte: maps.owner.nome, sincronizadoEm: new Date(client.externo.sincronizadoEm).toISOString() }
                : null,
        classificador: maps.classificador ? badgeOf(client.classificador, maps.classificador) : null,
        importancia: importanceOf(client.importancia),
    }
}

/** Campos que a sincronização da fonte sobrescreve: somente leitura no cliente da fonte. */
const ERP_MANAGED_FIELDS = ["documento", "razaoSocial", "nomeFantasia", "cidade", "uf", "email", "endereco", "filialId"] as const

/** Endereço gravado → DTO (sem logradouro = sem endereço). */
function toAddress(endereco: IClient["endereco"]): ClientAddressDto | null {
    if (!endereco?.logradouro) return null
    return { logradouro: endereco.logradouro, complemento: endereco.complemento ?? "", bairro: endereco.bairro ?? "", cep: endereco.cep ?? "" }
}

export async function nameMaps(companyId: string, clients: IClient[], purchaseRules?: PurchaseRules, purchaseProfile?: PurchaseProfile, classificador?: LoadedClassificador | null): Promise<NameMaps> {
    const ids = clients.map((client) => client._id)
    const [branches, sellers, principals, owner, purchase, profile, active] = await Promise.all([
        Branch.find({ companyId }).select("_id nome").lean(),
        userDisplayNames(clients.map((client) => client.vendedorId)),
        ids.length ? Contact.find({ companyId, clientId: { $in: ids }, principal: true }).lean() : [],
        clients.some((client) => client.externo) ? getEntitySource(companyId, "clientes") : null,
        purchaseRules ?? getPurchaseRules(companyId),
        purchaseProfile ?? getPurchaseProfile(companyId),
        classificador !== undefined ? classificador : activeClassificador(companyId),
    ])
    return {
        classificador: active?.classes ?? null,
        branches: new Map(branches.map((branch) => [String(branch._id), branch.nome])),
        owner: owner ? { id: owner.id, nome: owner.nome } : null,
        sellers,
        principals: new Map((principals as IContact[]).map((contact) => [String(contact.clientId), contact])),
        purchase,
        profile,
    }
}

const encodeCursor = (client: IClient) => Buffer.from(JSON.stringify([client.razaoSocial, String(client._id)])).toString("base64url")

function decodeCursor(cursor: string | undefined): [string, string] | null {
    if (!cursor) return null
    try {
        const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as unknown
        if (Array.isArray(parsed) && typeof parsed[0] === "string" && typeof parsed[1] === "string" && Types.ObjectId.isValid(parsed[1])) {
            return [parsed[0], parsed[1]]
        }
    } catch {
        return null
    }
    return null
}

/** Filtro do Mongo da lista (escopo + filtros de tela) e o que a lista e a exportação reaproveitam. */
export interface ClientListFilter {
    filter: Record<string, unknown>
    purchase: PurchaseRules
    profile: PurchaseProfile
    fields: Awaited<ReturnType<typeof getVisibleCustomFields>>
    classificador: LoadedClassificador | null
    faixaEmRisco: boolean
    tagsAtivas: (typeof PURCHASE_TAGS)[number][]
}

/** Dia `AAAA-MM-DD` (UTC) → início do dia; `next` = início do dia seguinte (limite exclusivo do "até"). */
const dayStart = (day: string, next = false) => new Date(Date.parse(`${day}T00:00:00.000Z`) + (next ? 86_400_000 : 0))

export async function buildClientListFilter(ctx: CompanyContext, query: ClientListFiltersQuery): Promise<ClientListFilter> {
    const base = await clientScopeFilter(ctx)
    const and: Record<string, unknown>[] = [base]
    const search = await clientSearchFilter(ctx.companyId, query.busca)
    if (search) and.push(search)
    // Filtros de tela só restringem DENTRO do escopo.
    if (query.filial?.length) and.push({ filialId: { $in: query.filial.map((id) => new Types.ObjectId(id)) } })
    // "Bolsão" (`sem`) só com "Ver o Bolsão"; sem a permissão, o valor é ignorado (link antigo).
    const vendedores = (query.vendedor ?? []).filter((id) => id !== BOLSAO_SELLER_FILTER || ctx.can("conversations.bolsao"))
    if (vendedores.length) {
        and.push({ vendedorId: { $in: vendedores.map((id) => (id === BOLSAO_SELLER_FILTER ? null : new Types.ObjectId(id))) } })
    }
    // Situação de compra: cada cliente pela regra da filial dele (ou a da empresa).
    const purchase = await getPurchaseRules(ctx.companyId)
    // Sem a faixa "Em risco" em nenhuma regra, `em_risco` (ex.: link antigo) é ignorado, como a opção que sumiu do filtro.
    const faixaEmRisco = usesRiskBand(purchase)
    const statuses = faixaEmRisco ? PURCHASE_STATUSES : PURCHASE_STATUSES.filter((status) => status !== "em_risco")
    const compras = statuses.filter((status) => query.compras?.includes(status))
    if (compras.length > 0 && compras.length < statuses.length) and.push(purchaseStatusFilter(purchase, compras))
    // Período da última compra: dias inclusivos; quem não tem compra registrada fica de fora.
    if (query.compraDe || query.compraAte) {
        and.push({ ultimaCompraEm: { $ne: null, ...(query.compraDe ? { $gte: dayStart(query.compraDe) } : {}), ...(query.compraAte ? { $lt: dayStart(query.compraAte, true) } : {}) } })
    }
    // Perfil de compra: qualquer uma das tags; tag desligada pela empresa (ex.: link antigo) é ignorada.
    const profile = await getPurchaseProfile(ctx.companyId)
    const tagsAtivas = PURCHASE_TAGS.filter((tag) => purchaseTagCondition(tag, profile, {}) !== null)
    const perfil = (query.perfil ?? []).flatMap((tag) => purchaseTagCondition(tag, profile, purchaseStatusFilter(purchase, ["ativo"])) ?? [])
    if (perfil.length) and.push({ $or: perfil })
    // Campos personalizados: filtro só nos campos que a pessoa vê e que estão marcados como filtro.
    const fields = await getVisibleCustomFields(ctx, "clientes")
    for (const raw of query.campos ?? []) {
        const fieldFilter = decodeFieldFilter(raw)
        const def = fieldFilter ? fields.find((item) => item.chave === fieldFilter.chave && item.usos.filtro) : undefined
        if (!fieldFilter || !def || !isActiveFilter(def, fieldFilter)) throw new DomainError(400, "Filtro de campo personalizado inválido ou indisponível", "INVALID_FIELD_FILTER", { filtro: raw })
        and.push(fieldFilterQuery(fieldFilter))
    }
    // Importância do cliente (issue #87): várias juntas trazem quem tem qualquer uma.
    const byImportance = importanceFilter(query.importancia)
    if (byImportance) and.push(byImportance)
    // Agente Classificador: classe e recompra só filtram com ele ligado (link antigo com ele desligado é ignorado).
    const classificador = await activeClassificador(ctx.companyId)
    if (classificador) {
        const byClass = query.classe?.length ? classFilter(query.classe, new Set(classificador.classes.map((item) => item.id))) : null
        const byRepurchase = repurchaseFilter(query.recompra ?? [])
        if (byClass) and.push(byClass)
        if (byRepurchase) and.push(byRepurchase)
    }
    return { filter: and.length === 1 ? base : { $and: and }, purchase, profile, fields, classificador, faixaEmRisco, tagsAtivas }
}

export async function listClients(ctx: CompanyContext, query: ClientListQuery): Promise<ClientListResponse> {
    await dbConnect()
    const { filter, purchase, profile, fields, classificador, faixaEmRisco, tagsAtivas } = await buildClientListFilter(ctx, query)
    const columns = fields.filter((def) => def.usos.lista).map((def) => def.chave)
    const cursor = decodeCursor(query.cursor)
    const page = cursor
        ? { $and: [filter, { $or: [{ razaoSocial: { $gt: cursor[0] } }, { razaoSocial: cursor[0], _id: { $gt: new Types.ObjectId(cursor[1]) } }] }] }
        : filter

    const [rows, total, source] = await Promise.all([
        Client.find(page).sort({ razaoSocial: 1, _id: 1 }).limit(query.limit + 1).lean(),
        Client.countDocuments(filter),
        getEntitySource(ctx.companyId, "clientes"),
    ])
    const sync = source ? await getSyncState(source.id, "clientes") : null
    const hasMore = rows.length > query.limit
    const items = (hasMore ? rows.slice(0, query.limit) : rows) as IClient[]
    const maps = await nameMaps(ctx.companyId, items, purchase, profile, classificador)
    return {
        items: items.map((client) => toListItem(client, maps, columns)),
        nextCursor: hasMore ? encodeCursor(items[items.length - 1]!) : null,
        total,
        fonteClientes: source ? { nome: source.nome, sincronizadoEm: sync?.sincronizadoEm ? new Date(sync.sincronizadoEm).toISOString() : null } : null,
        faixaEmRisco,
        tagsAtivas,
    }
}

export async function getClient(ctx: CompanyContext, clientId: string): Promise<ClientDetailDto> {
    await dbConnect()
    const client = await findScopedClient(ctx, clientId)
    const [maps, contacts, memories, visibleFields] = await Promise.all([
        nameMaps(ctx.companyId, [client]),
        Contact.find({ companyId: ctx.companyId, clientId: client._id, arquivadoEm: null }).sort({ principal: -1, nome: 1 }).lean(),
        ClientMemory.find({ companyId: ctx.companyId, clientId: client._id }).sort({ ativa: -1, createdAt: -1 }).limit(30).lean(),
        getVisibleCustomFields(ctx, "clientes"),
    ])
    // Só campos ativos e que a pessoa pode ver (crédito e compras têm permissão própria).
    const stored = (client.campos ?? {}) as CustomFieldValues
    const campos = Object.fromEntries(visibleFields.filter((def) => def.chave in stored).map((def) => [def.chave, stored[def.chave]!]))
    const conversas = await contactConversationIds(ctx, (contacts as IContact[]).map((contact) => contact._id))
    const ultimaTroca = client.filialHistorico?.at(-1)
    const carteira = (client.carteiraHistorico ?? []).map(toPortfolioChange)
    const names = await userDisplayNames([ultimaTroca?.porId, ...carteira.flatMap((change) => [change.de, change.para, change.porId])].filter(Boolean) as string[])
    const porNome = ultimaTroca ? names.get(String(ultimaTroca.porId)) : undefined
    return {
        ...toListItem(client, maps),
        email: client.email ?? null,
        endereco: toAddress(client.endereco),
        filialAlteracao: ultimaTroca ? { em: new Date(ultimaTroca.em).toISOString(), por: porNome ?? null, motivo: ultimaTroca.motivo } : null,
        carteiraHistorico: buildPortfolioPeriods(carteira, names).map((period) => ({
            id: period.id,
            dono: period.donoId ? { id: period.donoId, nome: names.get(period.donoId) ?? "Usuário removido" } : null,
            desde: period.desde?.toISOString() ?? null,
            ate: period.ate?.toISOString() ?? null,
            entrada: period.entrada,
            saida: period.saida,
        })),
        contatos: (contacts as IContact[]).map((contact) => ({ ...toContactDto(contact, maps.owner), conversaId: conversas.get(String(contact._id)) ?? null })),
        memorias: memories.map(toMemoryDto),
        campos,
    }
}

type StoredPortfolioChange = NonNullable<IClient["carteiraHistorico"]>[number]

const toPortfolioChange = (change: StoredPortfolioChange): PortfolioChange => ({
    de: change.de ? String(change.de) : null,
    para: change.para ? String(change.para) : null,
    em: new Date(change.em),
    evento: change.evento as PortfolioEvent,
    porId: change.porId ? String(change.porId) : null,
    dias: change.dias ?? null,
})

const snapshot = (client: Pick<IClient, "documento" | "tipoPessoa" | "razaoSocial" | "nomeFantasia" | "cidade" | "uf" | "email" | "endereco" | "filialId" | "vendedorId">) => ({
    documento: client.documento ?? null,
    tipoPessoa: clientTipoPessoa(client),
    razaoSocial: client.razaoSocial,
    nomeFantasia: client.nomeFantasia ?? null,
    cidade: client.cidade ?? "",
    uf: client.uf ?? "",
    email: client.email ?? null,
    endereco: toAddress(client.endereco),
    filialId: client.filialId ? String(client.filialId) : null,
    vendedorId: client.vendedorId ? String(client.vendedorId) : null,
})

const isDuplicateKey = (error: unknown) => typeof error === "object" && error !== null && (error as { code?: number }).code === 11000
// Erro no campo do documento (aba Geral), não só no toast (#137).
const duplicateDocument = () => fieldDomainError(409, "Já existe um cliente com este documento nesta empresa", "DOCUMENT_TAKEN", "documento")

interface RegisterClientOptions {
    /** Agente Garimpeiro (ZC-50): cliente sem filial quando o endereço não decide; marca de cliente garimpado. */
    allowNoBranch?: boolean
    garimpagem?: { runId: string; em: Date }
    /** Gravação que só vale junto com o cliente, na mesma transação: se lançar, o cliente não fica gravado. */
    juntoCom?: (client: Pick<IClient, "_id" | "filialId">, session: ClientSession | undefined) => Promise<void>
}

/** Cadastra o cliente e devolve a ficha completa. */
export async function createClient(ctx: CompanyContext, input: ClientData, options: Omit<RegisterClientOptions, "juntoCom"> = {}): Promise<ClientDetailDto> {
    return getClient(ctx, String((await registerClient(ctx, input, options))._id))
}

/**
 * Cadastra o cliente e devolve o que foi gravado, sem ler mais nada depois: quem continua o trabalho (vínculo do
 * contato) não para no meio porque a leitura da ficha falhou.
 */
export async function registerClient(ctx: CompanyContext, input: ClientData, options: RegisterClientOptions = {}): Promise<IClient> {
    await dbConnect()
    await assertClientPlacement(ctx, { filialId: input.filialId, vendedorId: input.vendedorId }, { allowNoBranch: options.allowNoBranch })
    // Sem documento não há o que colidir: vários clientes sem CNPJ/CPF convivem na empresa (ZC-43).
    if (input.documento && (await Client.exists({ companyId: ctx.companyId, documento: input.documento }))) throw duplicateDocument()
    // Limite de clientes do plano da empresa (ZC-12).
    await assertCanAdd(String(ctx.companyId), "clientes")
    // Celular único na empresa: nenhum contato do cadastro pode ser de outro cliente (erro no celular do contato, #157).
    for (const [index, contato] of input.contatos.entries()) await assertCelularAvailable(ctx, contato.celular, null, `contatos.${index}.celular`)
    // Cliente novo é do cadastro (não veio da fonte): nenhum campo personalizado fica travado.
    const campos = input.campos ? await prepareCustomFieldValues({ companyId: ctx.companyId, entidade: "clientes", current: null, input: input.campos, lockedSource: null, can: (key) => ctx.can(key) }) : null

    const audit = createAuditContext(ctx.auth.authId)
    // Um documento por tentativa: a transação refeita não reaproveita o que o Mongoose já marcou como salvo.
    const buildClient = () => new Client({
        companyId: ctx.companyId,
        documento: input.documento ?? null,
        tipoPessoa: input.tipoPessoa,
        razaoSocial: input.razaoSocial,
        razaoSocialDaFantasia: input.razaoSocialDaFantasia,
        nomeFantasia: input.nomeFantasia || null,
        cidade: input.cidade,
        uf: input.uf,
        email: input.email ?? null,
        endereco: input.endereco ?? null,
        filialId: input.filialId,
        vendedorId: input.vendedorId,
        ...bolsaoSet(bolsaoTransition({ before: undefined, after: input.vendedorId, current: null, motivo: "nunca_teve_dono", now: new Date() })),
        carteiraHistorico: [portfolioPush({ before: null, after: input.vendedorId, evento: "cadastro", porId: ctx.auth.userId, now: new Date() }).$push?.carteiraHistorico].filter(Boolean),
        busca: buildClientSearch(input),
        campos: campos ? Object.fromEntries(Object.entries(campos.set).map(([path, value]) => [path.slice("campos.".length), value])) : {},
        ...(options.garimpagem ? { garimpagem: { runId: new Types.ObjectId(options.garimpagem.runId), em: options.garimpagem.em, barrada: null } } : {}),
    })
    const persist = async (session?: ClientSession) => {
        const doc = buildClient()
        doc.set("_auditContext", audit)
        try {
            await doc.save({ session })
        } catch (error) {
            if (isDuplicateKey(error)) throw duplicateDocument()
            throw error
        }
        await options.juntoCom?.(doc, session)
        return doc
    }
    const client = options.juntoCom ? await inTransaction(persist) : await persist()

    // O schema já garante celulares distintos e exatamente um principal.
    for (const contato of input.contatos) {
        const contact = new Contact({
            companyId: ctx.companyId,
            clientId: client._id,
            nome: contato.nome,
            cargo: contato.cargo,
            celular: contato.celular ?? null,
            whatsappValido: normalizePhone(contato.celular).whatsappValido,
            telefone: contato.telefone ?? null,
            filialId: input.filialId,
            origem: "cadastro",
            principal: contato.principal,
        })
        contact.set("_auditContext", audit)
        await contact.save()
    }

    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Cliente",
        entidadeId: String(client._id),
        acao: "CRIAR",
        depois: { ...snapshot(client), contatos: input.contatos.map((contato) => contato.celular ?? contato.telefone), ...(campos && Object.keys(campos.depois).length ? { campos: campos.depois } : {}) },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ clientId: String(client._id) }, "[clients] Cliente cadastrado")
    notifyTotalChanged(String(ctx.companyId), "clientes")
    // Cliente novo com campo personalizado: o público de campanha que filtra por ele recalcula (ZC-87).
    if (campos && Object.keys(campos.depois).length) await publishClientUpdated(ctx, { clientId: String(client._id), filialId: input.filialId })
    return client.toObject() as IClient
}

export async function updateClient(ctx: CompanyContext, clientId: string, update: ClientUpdate, options: { juntoCom?: JoinedWrite } = {}): Promise<ClientDetailDto> {
    await dbConnect()
    const { campos: camposInput, ...input } = update
    const current = await findScopedClient(ctx, clientId)
    const owner = current.externo ? await getEntitySource(ctx.companyId, "clientes") : null
    const fromOwner = Boolean(current.externo && owner && String(current.externo.fonteId) === owner.id)
    if (fromOwner && owner) {
        const before = snapshot(current) as Record<string, unknown>
        // JSON: o endereço é objeto (o formulário reenvia os mesmos valores sem que isso conte como mudança).
        const touched = ERP_MANAGED_FIELDS.filter((field) => input[field] !== undefined && JSON.stringify(input[field] ?? null) !== JSON.stringify(before[field] ?? null))
        if (touched.length) {
            throw new DomainError(409, `Cliente do ${owner.nome}: documento, nome, cidade, UF, e-mail, endereço e filial são atualizados pela sincronização`, "ERP_MANAGED", { campos: touched })
        }
    }
    // Trocar a filial é só pelo `PATCH /clients/{id}/branch` (com o motivo); aqui só se preenche a filial vazia.
    if (current.filialId && input.filialId !== undefined && input.filialId !== String(current.filialId)) {
        throw new DomainError(409, "Para trocar a filial, use \"Trocar filial\" na ficha do cliente e informe o motivo", "BRANCH_CHANGE_REQUIRES_REASON")
    }
    // Tipo de pessoa e documento já gravados ficam travados; sem documento, o tipo troca e o documento pode ser preenchido (ZC-43).
    const tipoAtual = clientTipoPessoa(current)
    const tipoPessoa = input.tipoPessoa ?? tipoAtual
    if (current.documento && tipoPessoa !== tipoAtual) {
        throw fieldDomainError(409, "O tipo de pessoa só pode ser trocado em cliente sem documento", "CLIENT_TYPE_LOCKED", "tipoPessoa")
    }
    if (current.documento && input.documento === null) {
        throw fieldDomainError(409, "O documento já cadastrado não pode ser removido", "DOCUMENT_LOCKED", "documento")
    }
    const next = { ...snapshot(current), ...Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)), tipoPessoa } as ReturnType<typeof snapshot>
    if (!documentMatchesTipo(next.documento, tipoPessoa)) throw fieldDomainError(400, documentTipoMessage(tipoPessoa), "INVALID_DOCUMENT", "documento")
    // Pessoa física não tem nome fantasia.
    if (tipoPessoa === "pf") next.nomeFantasia = null
    // Razão social que é cópia da fantasia (marcada na gravação, `razaoSocialDaFantasia`) acompanha a fantasia enquanto
    // a própria razão social não vem trocada. O formulário reenvia a cópia já resolvida (razão social = fantasia nova),
    // que também conta como não trocada. Razão social igual à fantasia sem a marca é dado real e nunca é tocada.
    const fantasiaFinal = ((input.nomeFantasia !== undefined ? input.nomeFantasia : current.nomeFantasia) ?? "").trim()
    const razaoInformada = input.razaoSocial?.trim()
    const followsFantasia =
        tipoPessoa === "pj" &&
        current.razaoSocialDaFantasia === true &&
        (razaoInformada === undefined || razaoInformada === current.razaoSocial || (razaoInformada !== "" && razaoInformada === fantasiaFinal))
    if (followsFantasia) next.razaoSocial = ""
    const nameIssues = clientNameIssues(next)
    if (nameIssues.length) {
        throw new DomainError(400, nameIssues[0]!.message, "INVALID_CLIENT_NAME", { fieldErrors: nameIssues.map((issue) => ({ field: issue.field, reason: issue.message })) })
    }
    const razaoSocialDaFantasia = nameFromFantasia(next)
    // Pessoa jurídica sem razão social: a fantasia é o nome gravado.
    next.razaoSocial = resolveClientName(next)
    if (input.filialId !== undefined || input.vendedorId !== undefined) {
        await assertClientPlacement(ctx, { filialId: next.filialId, vendedorId: next.vendedorId })
    }
    if (input.documento && input.documento !== current.documento && (await Client.exists({ companyId: ctx.companyId, documento: input.documento }))) {
        throw duplicateDocument()
    }
    const campos = camposInput
        ? await prepareCustomFieldValues({ companyId: ctx.companyId, entidade: "clientes", current: current.campos as CustomFieldValues, input: camposInput, lockedSource: fromOwner ? owner!.nome : null, can: (key) => ctx.can(key) })
        : null
    const $set: Record<string, unknown> = { ...input, ...campos?.set, busca: buildClientSearch(next) }
    let historyPush: ReturnType<typeof portfolioPush> = {}
    if (input.vendedorId !== undefined) {
        const before = current.vendedorId ? String(current.vendedorId) : null
        const now = new Date()
        Object.assign($set, bolsaoSet(bolsaoTransition({ before, after: next.vendedorId, current: readBolsaoMark(current.bolsao), motivo: "devolvido", now })))
        historyPush = portfolioPush({ before, after: next.vendedorId, evento: "edicao", porId: ctx.auth.userId, now })
        // Dono novo pelo formulário encerra o Prazo para vender cliente do Bolsão do anterior (issue #245).
        if (before !== (next.vendedorId ?? null)) $set.carteiraTeste = null
    }
    if (input.nomeFantasia !== undefined || next.nomeFantasia === null) $set.nomeFantasia = next.nomeFantasia || null
    if (input.razaoSocial !== undefined || next.razaoSocial !== current.razaoSocial) $set.razaoSocial = next.razaoSocial
    if (razaoSocialDaFantasia !== (current.razaoSocialDaFantasia === true)) $set.razaoSocialDaFantasia = razaoSocialDaFantasia
    try {
        await writeWith(options.juntoCom, async (...write) => Client.updateOne({ _id: current._id, companyId: ctx.companyId }, { $set, ...historyPush, _auditContext: createAuditContext(ctx.auth.authId) }, ...write))
    } catch (error) {
        if (isDuplicateKey(error)) throw duplicateDocument()
        throw error
    }
    if (input.filialId !== undefined && input.filialId !== snapshot(current).filialId) {
        // Cliente sem filial que ganhou uma: os contatos acompanham (escopo de conversas e campanhas).
        await Contact.updateMany({ companyId: ctx.companyId, clientId: current._id }, { $set: { filialId: input.filialId } })
    }
    const { antes, depois } = diffSnapshots(snapshot(current), next)
    if (campos && Object.keys(campos.depois).length) {
        antes.campos = campos.antes
        depois.campos = campos.depois
    }
    if (Object.keys(depois).length > 0) {
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: "Cliente", entidadeId: clientId, acao: "ATUALIZAR", antes, depois })
    }
    // O card do funil mostra nome, documento, cidade/UF e campos do cliente (ZC-46).
    if (touchesCard(depois)) await publishClientUpdated(ctx, { clientId, filialId: next.filialId })
    return getClient(ctx, clientId)
}
