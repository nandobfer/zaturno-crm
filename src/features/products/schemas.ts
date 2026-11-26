import { z } from "zod"
import { UFS } from "@/lib/constants/ufs"
import { MAX_IMPORT_ROWS } from "@/features/spreadsheet-import/types"
import { STOCK_FILTER_STATUSES } from "@/features/stock/constants"
import { ALL_UFS, BASE_CONDITION } from "./pricing"
import { activeBasePriceIssue } from "./price-rules"

/** Mostra ao assistente/MCP o valor aceito em `uf`, inclusive o coringa de todas as UFs. */
const UF_DESCRIPTION = `Sigla da UF (ex.: SP) ou "${ALL_UFS}" para todas as UFs`

/**
 * Cadastro de produto (mesmo schema na API e no formulário). Produto ativo precisa de preço; R$ 0,00 =
 * grátis (ZC-35). `preco: null` = sem preço, aceito só no inativo: não grava preço (mantém os atuais).
 */
export const productInputSchema = z
    .object({
    sku: z.string().trim().min(1, "Informe o SKU").max(60, "Máximo de 60 caracteres").regex(/^\S+$/, "O SKU não pode ter espaços"),
    nome: z.string().trim().min(2, "Informe ao menos 2 caracteres").max(160, "Máximo de 160 caracteres"),
    descricao: z.string().trim().max(2000, "Máximo de 2.000 caracteres"),
    categoria: z.string().trim().max(60, "Máximo de 60 caracteres"),
    unidade: z.string().trim().min(1, "Informe a unidade").max(10, "Máximo de 10 caracteres"),
    preco: z.number({ message: "Informe o preço" }).min(0, "O preço não pode ser negativo").max(1_000_000_000, "Preço muito alto").nullable(),
    ativo: z.boolean(),
    /** Campos personalizados do produto (`{ chave: valor }`): validados no servidor contra os campos da empresa. */
    campos: z.record(z.string(), z.unknown()).optional(),
    })
    .superRefine((data, ctx) => {
        const issue = activeBasePriceIssue(data.ativo, data.preco)
        if (issue) ctx.addIssue({ code: "custom", message: issue, path: ["preco"] })
    })
export type ProductInput = z.input<typeof productInputSchema>
export type ProductData = z.output<typeof productInputSchema>

export const DEFAULT_PRODUCT: ProductData = {
    sku: "",
    nome: "",
    descricao: "",
    categoria: "",
    unidade: "un",
    preco: 0,
    ativo: true,
}

export const PRODUCT_SORTS = ["nome", "preco_asc", "preco_desc", "atualizado"] as const
export type ProductSort = (typeof PRODUCT_SORTS)[number]

/**
 * Consulta de produtos: busca, categoria, ativo, "com oferta vigente", a UF do preço exibido
 * (`*` = Todas as UFs), ordenação e filtros dos campos personalizados (formato `features/custom-fields/filters.ts`).
 */
export const productListQuerySchema = z.object({
    busca: z.string().trim().max(120).optional(),
    categoria: z.array(z.string().trim().max(60)).optional(),
    situacao: z.array(z.enum(["ativo", "inativo"])).optional(),
    oferta: z.enum(["vigente"]).optional(),
    uf: z
        .string()
        .trim()
        .toUpperCase()
        .refine((uf) => uf === ALL_UFS || UFS.includes(uf), "UF inválida")
        .optional()
        .describe(UF_DESCRIPTION),
    ordem: z.enum(PRODUCT_SORTS).optional(),
    campos: z.array(z.string().max(500)).max(50).optional(),
    /** Filial da coluna Disponível (issue #116); ausente = a primeira filial da pessoa. */
    estoqueFilial: z
        .string()
        .regex(/^[a-f0-9]{24}$/i)
        .optional(),
    /** Situação do estoque na filial escolhida. */
    estoque: z.array(z.enum(STOCK_FILTER_STATUSES)).optional(),
    /**
     * Seletor de produtos da campanha (issue #153): filiais do segmento (`todas` = todas as filiais da
     * empresa). Com ela, cada produto traz o disponível nessas filiais e o aviso (`estoqueCampanha`).
     */
    estoqueFiliais: z
        .array(z.union([z.literal("todas"), z.string().regex(/^[a-f0-9]{24}$/i)]))
        .max(500)
        .optional(),
    /** Com `estoqueFiliais`: só produtos com disponível maior que zero em alguma dessas filiais. */
    comEstoque: z.enum(["sim"]).optional(),
    /** Só estes produtos (os escolhidos de uma campanha). */
    ids: z
        .array(z.string().regex(/^[a-f0-9]{24}$/i))
        .max(200)
        .optional(),
})
export type ProductListQuery = z.infer<typeof productListQuerySchema>

/** Busca leve para os seletores (ofertas). */
export const productOptionsQuerySchema = z.object({
    busca: z.string().trim().max(120).optional(),
    ids: z
        .array(z.string().regex(/^[a-f0-9]{24}$/i))
        .max(200)
        .optional(),
})

/**
 * Preço de uma UF a partir de um dia (aba Preços do produto). `uf` = "*" (Todas as UFs) ou
 * a sigla; `vigenteDesde` em `yyyy-MM-dd` (Brasília; o servidor recusa dia passado); `valores` por
 * chave de condição — a base (à vista) é obrigatória; nas demais, vazio (`null`) = sem preço nessa
 * condição. À vista 0 = grátis; o 0 nas demais depende do produto (`priceValuesRule`): ativo recusa, inativo descarta.
 */
export const productPriceInputSchema = z.object({
    uf: z
        .string()
        .trim()
        .toUpperCase()
        .refine((uf) => uf === ALL_UFS || UFS.includes(uf), "UF inválida")
        .describe(UF_DESCRIPTION),
    vigenteDesde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data de início"),
    valores: z
        .record(z.string(), z.number().min(0, "O preço não pode ser negativo").max(1_000_000_000, "Preço muito alto").nullable())
        .refine((valores) => typeof valores[BASE_CONDITION] === "number", { message: "Informe o preço à vista", path: [BASE_CONDITION] })
        .transform((valores) => Object.fromEntries(Object.entries(valores).filter(([, valor]) => typeof valor === "number")) as Record<string, number>),
})
export type ProductPriceInput = z.input<typeof productPriceInputSchema>
export type ProductPriceData = z.output<typeof productPriceInputSchema>

/** Remover: `vigenteDesde` = cancelar um agendamento; sem ele = tirar a UF inteira (passa a valer "Todas as UFs"). */
export const productPriceRemoveSchema = z.object({
    uf: z.string().trim().toUpperCase(),
    vigenteDesde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})

const priceSheetCell = z.union([z.string().max(500), z.number(), z.boolean(), z.null()])

/**
 * Importação da tabela de preços (prévia e confirmação). O navegador só localiza o cabeçalho de
 * cada aba e manda as células com o cabeçalho normalizado; UF, colunas e valores são decididos no
 * servidor. `ufs` (confirmação) = UFs marcadas na prévia; ausente = todas as válidas.
 */
export const priceImportBodySchema = z.object({
    arquivoNome: z.string().trim().max(200).optional(),
    vigenteDesde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data de início"),
    abas: z
        .array(
            z.object({
                nome: z.string().trim().max(100),
                /** Cabeçalho normalizado → texto original (para listar as colunas ignoradas). */
                colunas: z.record(z.string().max(120), z.string().max(200)),
                linhas: z.array(z.object({ linha: z.number().int().positive(), celulas: z.record(z.string().max(120), priceSheetCell) })),
            }),
        )
        .min(1, "A planilha não tem abas")
        .max(60, "A planilha tem abas demais")
        .refine((abas) => abas.reduce((total, aba) => total + aba.linhas.length, 0) <= MAX_IMPORT_ROWS, `A planilha excede o limite de ${MAX_IMPORT_ROWS.toLocaleString("pt-BR")} linhas.`),
    ufs: z.array(z.string().trim().toUpperCase()).max(28).optional(),
})
export type PriceImportBody = z.infer<typeof priceImportBodySchema>
