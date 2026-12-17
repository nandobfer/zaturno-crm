import { assertCanAdd, notifyTotalChanged } from "@/features/company-plan/services/plan-limits"
import { Types, type AnyBulkWriteOperation } from "mongoose"
import { isWithinScope, type ScopeResult } from "@nandobfer/perfix"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { Client, type IClient } from "@/lib/db/models/Client"
import { Contact } from "@/lib/db/models/Contact"
import { recordAudit } from "@/lib/audit/record"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import type { ScopeName } from "@/lib/permissions/scopes"
import { UF_LIST } from "@/features/companies/schemas"
import { listCompanyMembers } from "@/features/users/services/company-members"
import {
    countTotals,
    type ImportExecutionResult,
    type ImportValidationResult,
    type RawImportRow,
    type ValidatedImportRow,
} from "@/features/spreadsheet-import/types"
import { buildTemplateWorkbook, cellText, type TemplateColumn } from "@/features/spreadsheet-import/utils/spreadsheet"
import { documentKind, normalizeDocument } from "../utils/document"
import { normalizeLandline, normalizePhone } from "../utils/phone"
import { clientAddressSchema, clientEmailSchema, documentMatchesTipo } from "../schemas"
import { clientNameIssues, nameFromFantasia, resolveClientName } from "../utils/client-name"
import { getEntitySource } from "@/features/data-sources/services/data-source-service"
import { buildClientSearch, normalizeSearch } from "../utils/search"
import { portfolioPush } from "./client-portfolio-store"
import { publishClientUpdated } from "./client-events"
import { hasEmoji } from "@/lib/text/emoji"
import { getActiveCustomFields } from "@/features/custom-fields/services/custom-field-service"
import { buildCustomFieldValuesSchema, customFieldIssues } from "@/features/custom-fields/schemas"
import { customFieldColumns, customFieldTemplateColumns, readCustomFieldCells, type CustomFieldColumn } from "@/features/custom-fields/utils/spreadsheet-columns"
import type { CustomFieldValues } from "@/features/custom-fields/types"

/**
 * Importação de clientes e contatos por planilha, no padrão da importação de fretes
 * do Smart Desk. Uma linha por contato; as colunas do cliente se repetem.
 * - Cliente identificado pelo DOCUMENTO na empresa; contato pelo CELULAR no cliente.
 * - Documento opcional (ZC-43): sem ele, o cliente é identificado pelo NOME (razão social, ou o nome fantasia na
 *   pessoa jurídica sem razão social) entre os clientes da empresa sem documento.
 * - Reimportar atualiza, nunca duplica; opt-out NUNCA é desfeito; importar NÃO cria lead.
 */

export const CLIENT_TEMPLATE_COLUMNS: TemplateColumn[] = [
    { header: "Documento", example: "11.222.333/0001-81", width: 20 },
    /** Opcional: PF ou PJ; vazio = deduzido do documento (sem documento, PJ). */
    { header: "Tipo de pessoa", example: "PJ", width: 14 },
    { header: "Razão social", example: "Transportes Exemplo Ltda", width: 32 },
    { header: "Nome fantasia", example: "Exemplo Log", width: 22 },
    { header: "Cidade", example: "Curitiba" },
    { header: "UF", example: "PR", width: 6 },
    { header: "E-mail", example: "compras@exemplo.com.br", width: 28 },
    { header: "Logradouro e número", example: "Rua Exemplo, 100", width: 28 },
    { header: "Complemento", example: "Sala 2" },
    { header: "Bairro", example: "Centro" },
    { header: "CEP", example: "80010-000", width: 12 },
    /** Obrigatória quando a empresa possui filiais; vazia quando não possui. */
    { header: "Filial código", example: "CWB" },
    { header: "Vendedor e-mail", example: "vendedor@empresa.com.br", width: 28 },
    { header: "Contato nome", example: "Maria Souza", width: 22 },
    { header: "Contato cargo", example: "Compradora" },
    { header: "Contato celular", example: "(41) 99999-0000", width: 18 },
    { header: "Contato telefone fixo", example: "(41) 3333-0000", width: 18 },
    { header: "Contato principal", example: "Sim" },
]

export interface ClientImportRowData {
    /** Só dígitos quando válido; o texto da célula quando inválido; `""` = sem documento. */
    documento: string
    /** `null` = célula ilegível (a linha vira erro). */
    tipoPessoa: "pf" | "pj" | null
    /** Nome gravado: a razão social ou, na pessoa jurídica sem ela, o nome fantasia. */
    razaoSocial: string
    /** `razaoSocial` é a cópia da fantasia (marca `razaoSocialDaFantasia` no cliente). */
    razaoSocialDaFantasia: boolean
    nomeFantasia: string | null
    cidade: string
    uf: string
    email: string | null
    /** `null` quando a planilha não traz endereço. */
    endereco: { logradouro: string; complemento: string; bairro: string; cep: string } | null
    filialCodigo: string
    vendedorEmail: string | null
    contatoNome: string | null
    contatoCargo: string
    celular: string | null
    /** Calculado do valor ORIGINAL (a canonicalização insere o 9 também em fixos). */
    celularValido: boolean
    /** Fixo do contato (sem o 9); fixo posto na coluna de celular vem para cá. */
    telefone: string | null
    principal: boolean
    /** Erro de leitura de um campo opcional (e-mail, endereço, fixo), dito na prévia. */
    campoInvalido: string | null
    /** Campos personalizados das pessoas (valores já validados); célula vazia fica de fora. */
    campos: CustomFieldValues
}

interface ResolvedRow extends ValidatedImportRow<ClientImportRowData> {
    /** Identidade do cliente na planilha: o documento ou, sem ele, `nome:{nome}`. */
    chave?: string
    /** Cliente já cadastrado (atualização). */
    clientId?: string
    filialId?: string | null
    vendedorId?: string | null
    /** Vendedor atual do cliente já cadastrado (`null` = Bolsão); cliente novo fica de fora. */
    vendedorAtual?: string | null
    /** Cliente da fonte dona (API de entrada): a planilha só mexe em vendedor e contatos. */
    daFonte?: boolean
}

/** Campos personalizados das PESSOAS da empresa viram colunas (os da fonte vêm da fonte, não da planilha). */
async function importFieldColumns(companyId: string): Promise<CustomFieldColumn[]> {
    const defs = (await getActiveCustomFields(companyId, "clientes")).filter((def) => def.preenchidoPor === "usuarios")
    return customFieldColumns(defs, CLIENT_TEMPLATE_COLUMNS.map((column) => column.header))
}

/** Modelo da planilha: as colunas fixas e uma por campo personalizado das pessoas. */
export async function clientImportTemplate(companyId: string): Promise<Uint8Array> {
    await dbConnect()
    return buildTemplateWorkbook([...CLIENT_TEMPLATE_COLUMNS, ...customFieldTemplateColumns(await importFieldColumns(companyId))], "Clientes")
}

const truthy = (value: string) => /^(s|sim|x|1|true|verdadeiro)$/i.test(value.trim())

/** "PF", "Física", "Pessoa física" → `pf`; "PJ", "Jurídica"… → `pj`; vazio → do documento (sem ele, `pj`); outro → `null`. */
function readTipoPessoa(value: string, documento: string | null): "pf" | "pj" | null {
    const text = normalizeSearch(value).replace(/^pessoa /, "")
    if (!text) return documento && documentKind(documento) === "cpf" ? "pf" : "pj"
    if (["pf", "f", "fisica"].includes(text)) return "pf"
    if (["pj", "j", "juridica"].includes(text)) return "pj"
    return null
}

const NO_DOCUMENT_KEY = "nome:"
/** Chave do cliente na planilha: o documento ou, sem ele, o nome. */
const clientKey = (dados: Pick<ClientImportRowData, "documento" | "razaoSocial">) => dados.documento || `${NO_DOCUMENT_KEY}${dados.razaoSocial}`

function readRow(row: RawImportRow, fieldColumns: readonly CustomFieldColumn[]): ClientImportRowData {
    const rawDocument = row.documento
    const valid = normalizeDocument(typeof rawDocument === "number" ? rawDocument : cellText(row, "documento"))
    const documento = valid ?? cellText(row, "documento")
    const tipoPessoa = readTipoPessoa(cellText(row, "tipo_de_pessoa"), valid)
    const razaoSocial = cellText(row, "razao_social")
    const nomeFantasia = tipoPessoa === "pf" ? null : cellText(row, "nome_fantasia") || null
    let celularRaw = cellText(row, "contato_celular")
    const fixoRaw = cellText(row, "contato_telefone_fixo")
    let campoInvalido: string | null = null
    // Fixo na coluna de celular (comum em planilhas de outros sistemas): vai para o fixo.
    let telefone = fixoRaw ? normalizeLandline(fixoRaw) : null
    if (fixoRaw && !telefone) campoInvalido = "Telefone fixo inválido: informe DDD e os 8 dígitos"
    if (celularRaw && normalizeLandline(celularRaw)) {
        telefone = telefone ?? normalizeLandline(celularRaw)
        celularRaw = ""
    }
    const email = clientEmailSchema.safeParse(cellText(row, "e_mail"))
    if (!email.success) campoInvalido = campoInvalido ?? "E-mail inválido"
    const address = clientAddressSchema.safeParse({
        logradouro: cellText(row, "logradouro_e_numero"),
        complemento: cellText(row, "complemento"),
        bairro: cellText(row, "bairro"),
        cep: cellText(row, "cep"),
    })
    if (!address.success) campoInvalido = campoInvalido ?? address.error.issues[0]?.message ?? "Endereço inválido"
    // Campos personalizados: o mesmo validador da tela (planilha não exige os obrigatórios).
    const fields = buildCustomFieldValuesSchema(fieldColumns.map((column) => column.def)).safeParse(readCustomFieldCells(row, fieldColumns))
    if (!fields.success) campoInvalido = campoInvalido ?? Object.values(customFieldIssues(fields.error))[0] ?? "Campo personalizado inválido"
    return {
        documento,
        tipoPessoa,
        razaoSocial: tipoPessoa ? resolveClientName({ tipoPessoa, razaoSocial, nomeFantasia }) : razaoSocial,
        razaoSocialDaFantasia: tipoPessoa ? nameFromFantasia({ tipoPessoa, razaoSocial, nomeFantasia }) : false,
        nomeFantasia,
        cidade: cellText(row, "cidade"),
        uf: cellText(row, "uf").toUpperCase(),
        email: email.success ? email.data : null,
        endereco: address.success ? address.data : null,
        filialCodigo: cellText(row, "filial_codigo").toUpperCase(),
        vendedorEmail: cellText(row, "vendedor_e_mail").toLowerCase() || null,
        contatoNome: cellText(row, "contato_nome") || null,
        contatoCargo: cellText(row, "contato_cargo"),
        celular: celularRaw ? (normalizePhone(celularRaw).e164 ?? celularRaw) : null,
        celularValido: celularRaw ? normalizePhone(celularRaw).whatsappValido : false,
        telefone,
        principal: truthy(cellText(row, "contato_principal")),
        campoInvalido,
        campos: fields.success ? fields.data : {},
    }
}

interface ValidationContext {
    branches: Map<string, string>
    sellers: Map<string, string>
    /** Clientes já cadastrados por chave (`clientKey`): pelo documento ou, sem ele, pelo nome. */
    existing: Map<string, IClient>
    /** Nomes com mais de um cliente sem documento na empresa: a linha sem documento não sabe qual atualizar. */
    ambiguous: Set<string>
    scope: ScopeResult<ScopeName>
    /** Fonte dona dos clientes (API de entrada): os clientes dela têm os campos da fonte mantidos. */
    owner: { id: string; nome: string } | null
    fieldColumns: CustomFieldColumn[]
    /** Celular → clientes que já têm um contato ativo com ele (o celular é único na empresa). */
    celularClients: Map<string, Set<string>>
}

async function loadContext(ctx: CompanyContext, documentos: string[], nomes: string[], celulares: string[]): Promise<ValidationContext> {
    const [branches, members, existing, unnamed, scope, owner, fieldColumns, celularContacts] = await Promise.all([
        Branch.find({ companyId: ctx.companyId, ativa: true }).select("_id codigo").lean(),
        listCompanyMembers(ctx.companyId),
        Client.find({ companyId: ctx.companyId, documento: { $in: documentos } }).lean(),
        // `documento: null` também traz quem não tem o campo (não existe na prática: o modelo grava `null`).
        nomes.length ? Client.find({ companyId: ctx.companyId, documento: null, razaoSocial: { $in: nomes } }).lean() : [],
        ctx.scope("clients.view"),
        getEntitySource(ctx.companyId, "clientes"),
        importFieldColumns(ctx.companyId),
        celulares.length ? Contact.find({ companyId: ctx.companyId, celular: { $in: celulares }, clientId: { $type: "objectId" }, arquivadoEm: null }).select("celular clientId").lean() : [],
    ])
    const celularClients = new Map<string, Set<string>>()
    for (const contact of celularContacts as Array<{ celular?: string | null; clientId?: unknown }>) {
        if (!contact.celular) continue
        celularClients.set(contact.celular, (celularClients.get(contact.celular) ?? new Set()).add(String(contact.clientId)))
    }
    const byName = new Map<string, IClient[]>()
    for (const client of unnamed as IClient[]) byName.set(client.razaoSocial, [...(byName.get(client.razaoSocial) ?? []), client])
    return {
        celularClients,
        branches: new Map(branches.map((branch) => [branch.codigo, String(branch._id)])),
        sellers: new Map(members.map((member) => [member.email.toLowerCase(), member.id])),
        existing: new Map([
            ...(existing as IClient[]).map((client) => [client.documento!, client] as const),
            ...[...byName].filter(([, list]) => list.length === 1).map(([nome, list]) => [`${NO_DOCUMENT_KEY}${nome}`, list[0]!] as const),
        ]),
        ambiguous: new Set([...byName].filter(([, list]) => list.length > 1).map(([nome]) => nome)),
        scope,
        owner: owner ? { id: owner.id, nome: owner.nome } : null,
        fieldColumns,
    }
}

function classify(rows: RawImportRow[], vc: ValidationContext): ResolvedRow[] {
    const seenContacts = new Set<string>()
    const clientSignature = new Map<string, string>()
    // Campos personalizados por cliente: linhas do mesmo cliente se completam (célula vazia não conta).
    const clientFields = new Map<string, Record<string, unknown>>()
    const celularCliente = new Map<string, string>()
    return rows.map((raw, index) => {
        const dados = readRow(raw, vc.fieldColumns)
        const linha = index + 2
        const erro = (motivo: string): ResolvedRow => ({ linha, status: "erro", motivo, dados })

        // Documento opcional (ZC-43); preenchido, continua validado.
        if (dados.documento && !normalizeDocument(dados.documento)) return erro("Documento (CNPJ/CPF) inválido")
        if (!dados.tipoPessoa) return erro("Tipo de pessoa inválido: use PF ou PJ")
        if (!documentMatchesTipo(dados.documento, dados.tipoPessoa)) return erro(dados.tipoPessoa === "pf" ? "Pessoa física com CNPJ: informe um CPF" : "Pessoa jurídica com CPF: informe um CNPJ")
        const nameIssue = clientNameIssues({ tipoPessoa: dados.tipoPessoa, razaoSocial: dados.razaoSocial, nomeFantasia: dados.nomeFantasia })[0]
        if (nameIssue) return erro(dados.tipoPessoa === "pf" ? "Nome completo obrigatório (coluna Razão social)" : nameIssue.field === "razaoSocial" ? "Razão social ou nome fantasia obrigatório" : "Nome fantasia com menos de 2 caracteres")
        if (dados.razaoSocial.length < 2) return erro("Razão social com menos de 2 caracteres")
        if (hasEmoji(dados.razaoSocial)) return erro("Razão social com emoji: remova os emojis")
        if (dados.nomeFantasia && hasEmoji(dados.nomeFantasia)) return erro("Nome fantasia com emoji: remova os emojis")
        if (dados.uf && !(UF_LIST as readonly string[]).includes(dados.uf)) return erro(`UF "${dados.uf}" inválida`)
        // Empresa sem filiais: clientes sem filial. Com filiais: o código é obrigatório.
        let filialId: string | null = null
        if (vc.branches.size === 0) {
            if (dados.filialCodigo) return erro("Esta empresa não possui filiais: deixe o código da filial vazio")
        } else {
            if (!dados.filialCodigo) return erro("Código da filial obrigatório")
            filialId = vc.branches.get(dados.filialCodigo) ?? null
            if (!filialId) return erro(`Filial "${dados.filialCodigo}" inexistente ou inativa na empresa`)
        }
        let vendedorId: string | null = null
        if (dados.vendedorEmail) {
            vendedorId = vc.sellers.get(dados.vendedorEmail) ?? null
            if (!vendedorId) return erro(`Vendedor "${dados.vendedorEmail}" não tem acesso a esta empresa`)
        }
        if (dados.campoInvalido) return erro(dados.campoInvalido)
        if (dados.celular && !dados.celularValido) return erro("Celular inválido para WhatsApp")
        if (!dados.celular && !dados.telefone && dados.contatoNome) return erro("Informe o celular ou o telefone fixo do contato")
        if (!dados.documento && vc.ambiguous.has(dados.razaoSocial)) return erro("Mais de um cliente sem documento com este nome na empresa: informe o documento")

        const chave = clientKey(dados)
        const repetido = dados.documento ? "Documento repetido" : "Cliente sem documento repetido"
        const signature = `${dados.razaoSocial.toLowerCase()}|${dados.filialCodigo}|${dados.tipoPessoa}`
        const previous = clientSignature.get(chave)
        if (previous && previous !== signature) return erro(`${repetido} na planilha com dados diferentes do cliente`)
        const knownFields = clientFields.get(chave) ?? {}
        const clash = Object.entries(dados.campos).find(([campo, value]) => campo in knownFields && JSON.stringify(knownFields[campo]) !== JSON.stringify(value))
        if (clash) return erro(`${repetido} na planilha com valores diferentes em "${clash[0]}"`)
        const contactKey = `${chave}|${dados.celular ?? `fixo:${dados.telefone ?? ""}`}`
        if (seenContacts.has(contactKey)) return erro(`${repetido} na planilha com o mesmo contato`)

        const existing = vc.existing.get(chave)
        if (dados.celular) {
            const owners = vc.celularClients.get(dados.celular)
            const ownId = existing ? String(existing._id) : null
            if (owners && [...owners].some((id) => id !== ownId)) return erro("Celular já cadastrado em um contato de outro cliente da empresa")
            const otherClient = celularCliente.get(dados.celular)
            if (otherClient && otherClient !== chave) return erro("Celular repetido na planilha em clientes diferentes")
        }
        const daFonte = Boolean(existing?.externo && vc.owner && String(existing.externo.fonteId) === vc.owner.id)
        if (existing && !isWithinScope(vc.scope, { filial: existing.filialId ? String(existing.filialId) : null, carteira: existing.vendedorId ? String(existing.vendedorId) : null })) {
            return erro("Cliente já cadastrado fora do seu escopo")
        }
        const finalSeller = vendedorId ?? (existing?.vendedorId ? String(existing.vendedorId) : null)
        // Cliente que já tem filial fica nela (da fonte dona, ou troca só pela ficha, com motivo): a planilha só preenche filial vazia.
        const currentBranch = existing?.filialId ? String(existing.filialId) : null
        const finalBranch = daFonte || currentBranch ? currentBranch : filialId
        if (!isWithinScope(vc.scope, { filial: finalBranch, carteira: finalSeller })) return erro("Filial ou vendedor fora do seu escopo")

        clientSignature.set(chave, signature)
        clientFields.set(chave, { ...knownFields, ...dados.campos })
        seenContacts.add(contactKey)
        if (dados.celular) celularCliente.set(dados.celular, chave)
        const aviso = daFonte
            ? `Cliente do ${vc.owner!.nome}: só vendedor, contato e campos da empresa são atualizados`
            : currentBranch && filialId !== currentBranch
              ? "Filial não alterada: para trocar, use \"Trocar filial\" na ficha do cliente"
              : undefined
        const vendedorAtual = existing ? (existing.vendedorId ? String(existing.vendedorId) : null) : undefined
        return {
            linha,
            status: existing ? "atualizacao" : "nova",
            ...(aviso ? { aviso } : {}),
            dados,
            chave,
            ...(existing ? { clientId: String(existing._id) } : {}),
            filialId: finalBranch,
            vendedorId,
            vendedorAtual,
            daFonte,
        }
    })
}

/** Nome da linha sem documento válido (a mesma regra de `readRow`), para achar o cliente já cadastrado sem documento. */
function undocumentedName(row: RawImportRow): string | null {
    if (normalizeDocument(typeof row.documento === "number" ? row.documento : cellText(row, "documento"))) return null
    const tipoPessoa = readTipoPessoa(cellText(row, "tipo_de_pessoa"), null)
    if (!tipoPessoa) return null
    return resolveClientName({ tipoPessoa, razaoSocial: cellText(row, "razao_social"), nomeFantasia: cellText(row, "nome_fantasia") }) || null
}

async function validateRows(ctx: CompanyContext, rows: RawImportRow[]): Promise<ResolvedRow[]> {
    await dbConnect()
    const documentos = [...new Set(rows.map((row) => normalizeDocument(cellText(row, "documento"))).filter((doc): doc is string => Boolean(doc)))]
    const nomes = [...new Set(rows.map(undocumentedName).filter((nome): nome is string => Boolean(nome)))]
    const celulares = [...new Set(rows.map((row) => normalizePhone(cellText(row, "contato_celular")).e164).filter((celular): celular is string => Boolean(celular)))]
    return classify(rows, await loadContext(ctx, documentos, nomes, celulares))
}

/** Clientes novos da planilha (um por cliente — documento ou, sem ele, nome —, mesmo com várias linhas de contato). */
async function assertImportFitsPlan(ctx: CompanyContext, resolved: ResolvedRow[]): Promise<void> {
    const novos = new Set(resolved.filter((row) => row.status === "nova").map((row) => row.chave)).size
    if (novos > 0) await assertCanAdd(String(ctx.companyId), "clientes", novos, { batch: true })
}

export async function validateClientImport(ctx: CompanyContext, rows: RawImportRow[]): Promise<ImportValidationResult<ClientImportRowData>> {
    const resolved = await validateRows(ctx, rows)
    await assertImportFitsPlan(ctx, resolved)
    const output = resolved.map(({ linha, status, motivo, aviso, dados }) => ({ linha, status, ...(motivo ? { motivo } : {}), ...(aviso ? { aviso } : {}), dados }))
    return { rows: output, totais: countTotals(output) }
}

export async function importClients(ctx: CompanyContext, rows: RawImportRow[], arquivoNome?: string): Promise<ImportExecutionResult> {
    const resolved = await validateRows(ctx, rows)
    // Importação inteira bloqueada quando os clientes novos passam do saldo do plano (ZC-12): nada é gravado.
    await assertImportFitsPlan(ctx, resolved)
    const valid = resolved.filter((row) => row.status !== "erro")
    const byClient = new Map<string, ResolvedRow[]>()
    for (const row of valid) byClient.set(row.chave!, [...(byClient.get(row.chave!) ?? []), row])
    // Cliente sem documento: o já cadastrado (mesmo nome) ou um novo, com o id gerado aqui para achar os contatos depois.
    const idByKey = new Map<string, Types.ObjectId>()
    for (const [chave, group] of byClient) if (!group[0]!.dados.documento) idByKey.set(chave, new Types.ObjectId(group[0]!.clientId))

    const now = new Date()
    const audit = { updatedBy: ctx.auth.authId, updatedAt: now }
    const clientOps: AnyBulkWriteOperation[] = [...byClient.entries()].map(([chave, group]) => {
        const first = group[0]!
        const seller = group.find((row) => row.vendedorId)?.vendedorId
        // Cliente da fonte dona (API de entrada): os campos dela ficam como a fonte mandou.
        const $set: Record<string, unknown> = first.daFonte
            ? { ...audit }
            : {
                  razaoSocial: first.dados.razaoSocial,
                  razaoSocialDaFantasia: first.dados.razaoSocialDaFantasia,
                  tipoPessoa: first.dados.tipoPessoa,
                  // Pessoa física não tem nome fantasia.
                  nomeFantasia: first.dados.tipoPessoa === "pf" ? null : first.dados.nomeFantasia,
                  cidade: first.dados.cidade,
                  uf: first.dados.uf,
                  filialId: first.filialId ? new Types.ObjectId(first.filialId) : null,
                  busca: buildClientSearch(first.dados),
                  // Vazio na planilha não apaga o que o cliente já tem.
                  ...(first.dados.email ? { email: first.dados.email } : {}),
                  ...(first.dados.endereco ? { endereco: first.dados.endereco } : {}),
                  ...audit,
              }
        // Vendedor vazio na planilha não apaga a carteira atual. Opt-out nunca é tocado.
        // Com vendedor, o cliente sai do Bolsão; cliente novo sem vendedor entra nele ("Nunca teve dono").
        if (seller) Object.assign($set, { vendedorId: new Types.ObjectId(seller), bolsao: null })
        // Dono novo pela planilha encerra o Prazo para vender cliente do Bolsão do anterior (issue #245).
        if (seller && seller !== first.vendedorAtual) $set.carteiraTeste = null
        // Histórico da carteira: só quando a planilha troca o dono ("Importação de planilha por {nome}").
        const history: Record<string, unknown> = seller ? portfolioPush({ before: first.vendedorAtual ?? null, after: seller, evento: "importacao", porId: ctx.auth.userId, now }) : {}
        // Campos personalizados das pessoas (também no cliente da fonte), de todas as linhas do cliente; célula vazia não apaga.
        for (const [campo, value] of Object.entries(Object.assign({}, ...group.map((row) => row.dados.campos)))) $set[`campos.${campo}`] = value
        const companyOid = new Types.ObjectId(ctx.companyId)
        const noDocumentId = idByKey.get(chave)
        return {
            updateOne: {
                filter: noDocumentId ? { companyId: companyOid, _id: noDocumentId } : { companyId: companyOid, documento: first.dados.documento },
                update: {
                    $set,
                    ...history,
                    $setOnInsert: {
                        createdBy: ctx.auth.authId,
                        createdAt: now,
                        optOut: null,
                        ...(noDocumentId ? { documento: null } : {}),
                        ...(seller ? {} : { vendedorId: null, bolsao: { desde: now, motivo: "nunca_teve_dono", deUserId: null } }),
                    },
                },
                upsert: true,
            },
        }
    })
    if (clientOps.length) await Client.bulkWrite(clientOps as never, { ordered: false })

    const documentos = [...byClient.keys()].filter((chave) => !idByKey.has(chave))
    const clients = await Client.find({ companyId: ctx.companyId, $or: [{ documento: { $in: documentos } }, { _id: { $in: [...idByKey.values()] } }] })
        .select("_id documento filialId")
        .lean()
    const byId = new Map(clients.map((client) => [String(client._id), client]))
    const byDocument = new Map(clients.filter((client) => client.documento).map((client) => [client.documento!, client]))
    const contactOps: AnyBulkWriteOperation[] = []
    const principalByClient = new Map<string, string>()
    for (const row of valid) {
        const noDocumentId = idByKey.get(row.chave!)
        const client = noDocumentId ? byId.get(String(noDocumentId)) : byDocument.get(row.dados.documento)
        if (!client || (!row.dados.celular && !row.dados.telefone)) continue
        const key = row.dados.celular ?? `fixo:${row.dados.telefone}`
        if (row.dados.principal) principalByClient.set(String(client._id), key)
        // Com celular, o contato desse celular; só com fixo, o contato da planilha com esse fixo.
        const filter = row.dados.celular
            ? { companyId: new Types.ObjectId(ctx.companyId), clientId: client._id, celular: row.dados.celular }
            : { companyId: new Types.ObjectId(ctx.companyId), clientId: client._id, celular: null, telefone: row.dados.telefone }
        contactOps.push({
            updateOne: {
                filter,
                update: {
                    $set: {
                        nome: row.dados.contatoNome ?? row.dados.razaoSocial,
                        cargo: row.dados.contatoCargo,
                        whatsappValido: Boolean(row.dados.celular),
                        ...(row.dados.telefone ? { telefone: row.dados.telefone } : {}),
                        filialId: client.filialId,
                        ...audit,
                    },
                    $setOnInsert: { origem: "importacao", principal: false, createdBy: ctx.auth.authId, createdAt: now },
                },
                upsert: true,
            },
        })
    }
    if (contactOps.length) await Contact.bulkWrite(contactOps as never, { ordered: false })
    await normalizePrincipals(ctx.companyId, clients.map((client) => client._id), principalByClient)

    const result: ImportExecutionResult = {
        criadas: valid.filter((row) => row.status === "nova").length,
        atualizadas: valid.filter((row) => row.status === "atualizacao").length,
        recusadas: resolved.length - valid.length,
        erros: resolved.filter((row) => row.status === "erro").map((row) => ({ linha: row.linha, motivo: row.motivo ?? "Linha inválida" })),
    }
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "ImportacaoClientes",
        entidadeId: arquivoNome ?? "planilha",
        acao: "IMPORTAR",
        depois: { arquivoNome: arquivoNome ?? null, criadas: result.criadas, atualizadas: result.atualizadas, recusadas: result.recusadas },
    })
    loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).info({ ...result, erros: undefined }, "[clients] Importação concluída")
    if (result.criadas > 0) notifyTotalChanged(String(ctx.companyId), "clientes")
    // Clientes já no funil podem ter mudado nome, cidade, campos e contato principal (card do funil, ZC-46). Cliente novo
    // com campo personalizado também avisa: o público de campanha que filtra por ele recalcula (ZC-87).
    const newWithFields = valid.some((row) => row.status === "nova" && Object.values(row.dados.campos).some(hasFieldValue))
    if (result.atualizadas > 0 || newWithFields) {
        // Um evento só, também nos canais das filiais dos clientes (quem só vê a própria filial ouve no canal dela).
        const filiais = [...new Set(clients.flatMap((client) => (client.filialId ? [String(client.filialId)] : [])))]
        await publishClientUpdated(ctx, { clientId: null, filialId: null }, filiais)
    }
    return result
}

const hasFieldValue = (value: unknown) => value !== null && value !== undefined && value !== "" && !(Array.isArray(value) && value.length === 0)

/**
 * Marca o principal pedido na planilha (pelo celular ou, só com fixo, `fixo:{telefone}`) e garante
 * exatamente um principal por cliente com contatos.
 */
async function normalizePrincipals(companyId: string, clientIds: Types.ObjectId[], requested: Map<string, string>) {
    for (const [clientId, key] of requested) {
        const target = key.startsWith("fixo:") ? { celular: null, telefone: key.slice(5) } : { celular: key }
        const chosen = await Contact.findOne({ companyId, clientId, ...target, arquivadoEm: null }).select("_id").lean()
        if (!chosen) continue
        await Contact.updateMany({ companyId, clientId, _id: { $ne: chosen._id } }, { $set: { principal: false } })
        await Contact.updateOne({ _id: chosen._id }, { $set: { principal: true } })
    }
    const withPrincipal = new Set(
        (await Contact.distinct("clientId", { companyId, clientId: { $in: clientIds }, principal: true })).map(String),
    )
    for (const clientId of clientIds) {
        if (withPrincipal.has(String(clientId))) continue
        const oldest = await Contact.findOne({ companyId, clientId, arquivadoEm: null }).sort({ createdAt: 1 }).select("_id").lean()
        if (oldest) await Contact.updateOne({ _id: oldest._id }, { $set: { principal: true } })
    }
}
