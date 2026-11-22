import { assertCanAdd } from "@/features/company-plan/services/plan-limits"
import { DomainError } from "@/lib/auth/company-route"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { parseCoordinates } from "@/lib/geo/maps-link"
import { countTotals, type ImportExecutionResult, type ImportRowStatus, type ImportValidationResult, type RawImportRow } from "@/features/spreadsheet-import/types"
import { buildTemplateWorkbook, type TemplateColumn } from "@/features/spreadsheet-import/utils/spreadsheet"
import { branchInputSchema, regionInputSchema, type BranchData } from "../schemas"
import type { BranchDto, RegionDto } from "../types"
import { assertCompany, createBranch, listBranches, updateBranch } from "./branch-service"
import { createRegion, listRegions, updateRegion } from "./region-service"
import type { Actor } from "./company-service"

/**
 * Importação de filiais e regionais por planilha, pela tela (Administração › Empresas › Filiais,
 * `branches.import`). Colunas: Código · Nome · Cidade · UF · Regional (código; criada se não
 * existir) · Nome da regional (cria ou renomeia) · Endereço · Coordenadas ("lat, lng" ou link do
 * Google Maps).
 * Cada linha de filial que já existe é comparada com o cadastro: mostra o valor anterior do que
 * muda, vira "sem alteração" quando nada muda e avisa os efeitos (UF, regional).
 * Reaproveita os serviços da tela (mesmas validações e auditoria). Reimportar não mexe na situação;
 * regional, endereço ou coordenadas vazios não mexem no que já existe.
 */

const TEMPLATE_COLUMNS: TemplateColumn[] = [
    { header: "Código", example: "CASCAVEL" },
    { header: "Nome", example: "Filial Cascavel", width: 26 },
    { header: "Cidade", example: "Cascavel", width: 20 },
    { header: "UF", example: "PR", width: 6 },
    { header: "Regional", example: "OESTE" },
    { header: "Nome da regional", example: "Oeste do Paraná", width: 22 },
    { header: "Endereço", example: "Av. Brasil, 1000 - Centro", width: 32 },
    { header: "Coordenadas", example: "-24.9555, -53.4552", width: 22 },
]

/** Campos como aparecem na prévia (o valor da planilha e, em `antes`, o do cadastro). */
export interface BranchImportShown {
    nome: string
    cidadeUf: string
    regional: string | null
    endereco: string | null
    coordenadas: string | null
}

/** Linha como aparece na prévia da tela. */
export interface BranchImportRowData extends BranchImportShown {
    codigo: string
    /** Valor gravado hoje, só nos campos que a linha muda. */
    antes?: Partial<BranchImportShown>
}

export interface BranchImportItem {
    linha: number
    codigo: string
    acao: ImportRowStatus
    motivo?: string
    data?: Omit<BranchData, "regionalId">
    regional?: string | null
    /** Nome da regional na planilha: cria com ele ou renomeia a existente. */
    regionalNome?: string | null
    dados: BranchImportRowData
    avisos: string[]
}

const text = (value: RawImportRow[string]) => (value === null || value === undefined ? "" : String(value).trim())
const coordText = (latitude?: number | null, longitude?: number | null) => (typeof latitude === "number" && typeof longitude === "number" ? `${latitude}, ${longitude}` : null)
const regionalText = (codigo: string | null, nome?: string | null) => (codigo ? (nome && nome !== `Regional ${codigo}` ? `${codigo} · ${nome}` : codigo) : null)

interface Compared {
    antes: Partial<BranchImportShown>
    avisos: string[]
}

/** O que a linha muda numa filial que já existe: valor anterior por campo e os efeitos que merecem aviso. */
function compare(item: Required<Pick<BranchImportItem, "data">> & Pick<BranchImportItem, "regional">, current: BranchDto, regionsById: Map<string, RegionDto>): Compared {
    const antes: Partial<BranchImportShown> = {}
    const avisos: string[] = []
    const { data } = item
    if (data.nome !== current.nome) antes.nome = current.nome
    if (data.cidade !== current.cidade || data.uf !== current.uf) antes.cidadeUf = [current.cidade, current.uf].filter(Boolean).join(" / ")
    if (data.uf !== current.uf) avisos.push(`UF muda de ${current.uf} para ${data.uf}: muda o preço dos produtos vendidos pela filial e as UFs das campanhas que a usam`)
    const currentRegion = current.regionalId ? regionsById.get(current.regionalId) : undefined
    if (item.regional && item.regional !== currentRegion?.codigo) {
        antes.regional = currentRegion ? regionalText(currentRegion.codigo, currentRegion.nome) : null
        avisos.push(`Regional muda de ${currentRegion?.codigo ?? "nenhuma"} para ${item.regional}: muda o acesso de quem está vinculado pela regional`)
    }
    if (data.endereco !== undefined && data.endereco !== current.endereco) antes.endereco = current.endereco || null
    if (data.latitude !== undefined && (data.latitude !== current.latitude || data.longitude !== current.longitude)) antes.coordenadas = coordText(current.latitude, current.longitude)
    return { antes, avisos }
}

export async function planBranchImport(companyId: string, rows: RawImportRow[]): Promise<BranchImportItem[]> {
    const [branches, regions] = await Promise.all([listBranches(companyId), listRegions(companyId)])
    const branchesByCode = new Map(branches.map((branch) => [branch.codigo, branch]))
    const regionsByCode = new Map(regions.map((region) => [region.codigo, region]))
    const regionsById = new Map(regions.map((region) => [region.id, region]))
    // Nomes de regional: os do cadastro e os que a planilha dá (código → nome e nome → código).
    const regionNameOwner = new Map(regions.map((region) => [region.nome, region.codigo]))
    const sheetRegionName = new Map<string, string>()
    // Regional criada ou renomeada pela primeira linha válida que a traz; as demais não repetem o aviso.
    const regionTouched = new Set<string>()
    const seenCodes = new Set<string>()
    const items: BranchImportItem[] = []

    for (const [index, row] of rows.entries()) {
        const linha = index + 2
        const coordenadas = text(row.coordenadas)
        const coords = parseCoordinates(coordenadas)
        const codigo = text(row.codigo).toUpperCase()
        const regional = text(row.regional).toUpperCase() || null
        const regionalNome = (regional && text(row.nome_da_regional)) || null
        const dados: BranchImportRowData = {
            codigo,
            nome: text(row.nome),
            cidadeUf: [text(row.cidade), text(row.uf).toUpperCase()].filter(Boolean).join(" / "),
            regional: regionalText(regional, regionalNome ?? (regional ? regionsByCode.get(regional)?.nome : null)),
            endereco: text(row.endereco) || null,
            coordenadas: coords ? coordText(coords.latitude, coords.longitude) : coordenadas || null,
        }
        const erro = (motivo: string) => items.push({ linha, codigo, acao: "erro", motivo, dados, avisos: [] })

        const parsed = branchInputSchema.safeParse({
            codigo: text(row.codigo),
            nome: text(row.nome),
            cidade: text(row.cidade),
            uf: text(row.uf).toUpperCase(),
            regionalId: null,
            ...(dados.endereco ? { endereco: dados.endereco } : {}),
            ...(coords ?? {}),
            ativa: true,
        })
        if (coordenadas && !coords) {
            erro('Coordenadas inválidas: use "lat, lng" ou um link do Google Maps (links encurtados não servem)')
            continue
        }
        if (!parsed.success) {
            erro(parsed.error.issues.map((issue) => `${String(issue.path[0])}: ${issue.message}`).join("; "))
            continue
        }
        if (seenCodes.has(parsed.data.codigo)) {
            erro("Código repetido na planilha")
            continue
        }
        seenCodes.add(parsed.data.codigo)

        const region = regional ? regionsByCode.get(regional) : undefined
        if (region && !region.ativa) {
            erro(`A regional ${regional} está inativa`)
            continue
        }
        if (regional && regionalNome) {
            const nameCheck = regionInputSchema.shape.nome.safeParse(regionalNome)
            if (!nameCheck.success) {
                erro(`Nome da regional: ${nameCheck.error.issues[0]?.message}`)
                continue
            }
            const sheetName = sheetRegionName.get(regional)
            if (sheetName && sheetName !== regionalNome) {
                erro(`A regional ${regional} está com nomes diferentes na planilha (${sheetName} e ${regionalNome})`)
                continue
            }
            const owner = regionNameOwner.get(regionalNome)
            if (owner && owner !== regional) {
                erro(`O nome ${regionalNome} já é da regional ${owner}`)
                continue
            }
        }

        const data: Partial<BranchData> & Omit<BranchData, "regionalId"> = { ...parsed.data }
        delete data.regionalId
        if (regional && regionalNome) {
            sheetRegionName.set(regional, regionalNome)
            regionNameOwner.set(regionalNome, regional)
        }

        const avisos: string[] = []
        let regionChange = false
        if (regional && !regionTouched.has(regional)) {
            if (!region) {
                avisos.push(`Cria a regional ${regional}${regionalNome ? ` (${regionalNome})` : ""}`)
                regionChange = true
            } else if (regionalNome && regionalNome !== region.nome) {
                avisos.push(`Renomeia a regional ${regional}: ${region.nome} → ${regionalNome}`)
                regionChange = true
            }
            if (regionChange) regionTouched.add(regional)
        }

        const current = branchesByCode.get(data.codigo)
        let acao: ImportRowStatus = "nova"
        if (current) {
            const compared = compare({ data, regional }, current, regionsById)
            if (regionChange && compared.antes.regional === undefined && region) compared.antes.regional = regionalText(region.codigo, region.nome)
            const changed = Object.keys(compared.antes).length > 0 || regionChange
            acao = changed ? "atualizacao" : "sem_alteracao"
            if (Object.keys(compared.antes).length > 0) dados.antes = compared.antes
            avisos.push(...compared.avisos)
            if (changed && !current.ativa) avisos.push("Filial inativa: é atualizada e continua inativa")
        }
        items.push({ linha, codigo: data.codigo, acao, data, regional, regionalNome, dados, avisos })
    }
    return items
}

export interface BranchImportResult {
    criadas: number
    atualizadas: number
    regionaisCriadas: number
    regionaisRenomeadas: number
    /** Linhas válidas na prévia que o serviço recusou ao gravar (ex.: regional inativada no meio). */
    erros: Array<{ linha: number; motivo: string }>
}

/** Grava só as linhas novas e as que mudam, na ordem. Uma linha recusada não interrompe as demais. */
export async function applyBranchImport(companyId: string, items: BranchImportItem[], actor: Actor): Promise<BranchImportResult> {
    const result: BranchImportResult = { criadas: 0, atualizadas: 0, regionaisCriadas: 0, regionaisRenomeadas: 0, erros: [] }
    const regions = new Map((await listRegions(companyId)).map((region) => [region.codigo, region]))
    const branches = new Map((await listBranches(companyId)).map((branch) => [branch.codigo, branch]))

    for (const item of items) {
        if (item.acao === "erro" || item.acao === "sem_alteracao" || !item.data) continue
        try {
            let regionalId: string | null = null
            if (item.regional) {
                let region = regions.get(item.regional)
                if (!region) {
                    region = await createRegion(companyId, { codigo: item.regional, nome: item.regionalNome ?? `Regional ${item.regional}`, ativa: true }, actor)
                    result.regionaisCriadas++
                } else if (item.regionalNome && item.regionalNome !== region.nome) {
                    region = await updateRegion(companyId, region.id, { nome: item.regionalNome }, actor)
                    result.regionaisRenomeadas++
                }
                regions.set(region.codigo, region)
                regionalId = region.id
            }
            const current = branches.get(item.data.codigo)
            // Atualização mantém a situação (reimportar não reativa filial inativada) e, sem regional na linha, a regional atual.
            const fields: Partial<BranchData> = { ...item.data, ...(regionalId ? { regionalId } : {}) }
            delete fields.ativa
            const saved = current
                ? await updateBranch(companyId, current.id, fields, actor)
                : await createBranch(companyId, { ...item.data, regionalId }, actor)
            if (current) result.atualizadas++
            else result.criadas++
            branches.set(saved.codigo, saved)
        } catch (error) {
            if (!(error instanceof DomainError)) throw error
            result.erros.push({ linha: item.linha, motivo: error.message })
        }
    }
    return result
}

/** Importação inteira bloqueada quando as filiais novas (ativas) passam do saldo do plano (ZC-12, decisão do dono). */
async function assertBranchImportFitsPlan(companyId: string, items: BranchImportItem[]): Promise<void> {
    const novas = items.filter((item) => item.acao === "nova" && item.data && item.data.ativa !== false).length
    if (novas > 0) await assertCanAdd(companyId, "filiais", novas, { batch: true })
}

/** Modelo da tela. */
export function branchImportTemplate(): Uint8Array {
    return buildTemplateWorkbook(TEMPLATE_COLUMNS, "Filiais")
}

/** Prévia da tela: uma linha por linha da planilha, com o valor anterior do que muda, os avisos e o motivo do erro. */
export async function validateBranchImport(companyId: string, rows: RawImportRow[]): Promise<ImportValidationResult<BranchImportRowData>> {
    // Empresa antes: id inválido dá 404, não erro de conversão do Mongoose.
    await assertCompany(companyId)
    const items = await planBranchImport(companyId, rows)
    await assertBranchImportFitsPlan(companyId, items)
    const preview = items.map((item) => ({
        linha: item.linha,
        status: item.acao,
        ...(item.motivo ? { motivo: item.motivo } : {}),
        ...(item.avisos.length ? { aviso: item.avisos.join(" · ") } : {}),
        dados: item.dados,
    }))
    return { rows: preview, totais: countTotals(preview) }
}

/** Confirmação da tela: revalida, grava as válidas e audita os totais. */
export async function importBranches(companyId: string, rows: RawImportRow[], actor: Actor, arquivoNome?: string): Promise<ImportExecutionResult> {
    await assertCompany(companyId)
    const items = await planBranchImport(companyId, rows)
    await assertBranchImportFitsPlan(companyId, items)
    const applied = await applyBranchImport(companyId, items, actor)
    const erros = [...items.filter((item) => item.acao === "erro").map((item) => ({ linha: item.linha, motivo: item.motivo ?? "Linha inválida" })), ...applied.erros]
    const result: ImportExecutionResult = { criadas: applied.criadas, atualizadas: applied.atualizadas, recusadas: erros.length, erros }
    const extra = { regionaisCriadas: applied.regionaisCriadas, regionaisRenomeadas: applied.regionaisRenomeadas }
    await recordAudit({
        companyId,
        userId: actor.userId,
        authId: actor.authId,
        entidade: "ImportacaoFiliais",
        entidadeId: arquivoNome ?? "planilha",
        acao: "IMPORTAR",
        depois: { arquivoNome: arquivoNome ?? null, ...result, erros: undefined, ...extra },
    })
    loggerFor({ companyId, userId: actor.userId }).info({ ...result, erros: undefined, ...extra }, "[companies] Importação de filiais concluída")
    return result
}
