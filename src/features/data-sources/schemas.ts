import { z } from "zod"
import { CONNECTOR_IDS, DATA_ENTITIES } from "./constants"
import { DISCOUNT_TYPES } from "@/features/offers/constants"
import { productPriceInputSchema } from "@/features/products/schemas"
import { MONTH_PATTERN } from "@/features/purchase-history/utils/months"

/**
 * Formato do CRM: o que qualquer fonte de dados entrega ao motor. O adaptador de
 * cada fonte (API de entrada, planilha) traduz para cá; o motor só conhece este formato.
 */

const text = z.string().nullable().optional()

export const externalContactSchema = z.object({
    /** Vazio = razão social do cliente. */
    nome: text,
    /** Celular (WhatsApp), em qualquer formato; o motor normaliza como o canal WhatsApp. */
    celular: text,
    /** Telefone fixo, em qualquer formato; o motor grava sem o 9. */
    telefone: text,
})

export const externalClientSchema = z.object({
    /** Código do cliente na fonte. */
    codigoExterno: z.string().trim().min(1),
    documento: z.string(),
    razaoSocial: text,
    nomeFantasia: text,
    cidade: text,
    uf: text,
    email: text,
    endereco: z
        .object({ logradouro: text, complemento: text, bairro: text, cep: text })
        .nullable()
        .optional(),
    /**
     * Filial do cliente: o código da filial no CRM. Obrigatório quando a empresa tem filiais.
     */
    filial: z.string().trim().min(1).nullable().optional(),
    /** Aceito e IGNORADO (issue #86): o vendedor dono do cliente é definido só no CRM. */
    vendedorEmail: text.meta({ deprecated: true, description: "Ignorado: o vendedor dono do cliente é definido só no CRM (Bolsão, atendimento, venda, planilha ou carteira)." }),
    ultimaCompra: z.coerce.date().nullable().optional(),
    /**
     * Faturamento do cliente nos últimos 12 meses (R$), base da Importância do cliente. Omitido = não mexe;
     * `null` limpa (o CRM volta a somar as vendas convertidas nele).
     */
    faturamento12m: z
        .number()
        .nonnegative()
        .nullable()
        .optional()
        .meta({ description: "Faturamento dos últimos 12 meses em reais (base da Importância do cliente). Omitido mantém o valor; `null` limpa e o CRM volta a somar as vendas convertidas no CRM.", example: 152340.5 }),
    contatos: z.array(externalContactSchema).default([]),
    /**
     * Campos personalizados "preenchidos pela fonte" da empresa, pela chave (`GET /status` lista as
     * chaves e os tipos). Omitido = não mexe; `null` ou vazio limpa. Chave desconhecida, campo das
     * pessoas ou valor inválido: o cliente é ignorado com o motivo.
     */
    campos: z.record(z.string(), z.unknown()).optional(),
})
export type ExternalClient = z.input<typeof externalClientSchema>
export type ExternalClientData = z.output<typeof externalClientSchema>

/** Entidade na URL da aba "Fontes de dados". */
export const dataEntitySchema = z.enum(DATA_ENTITIES)

/** Troca da fonte dona: um conector ou "manual" (cadastro e planilha). */
export const entitySourceInputSchema = z.object({ fonte: z.enum(["manual", ...CONNECTOR_IDS], { message: "Escolha a fonte" }) })

/**
 * Preço de uma UF a partir de um dia: `uf` = `"*"` (Todas as UFs, vale onde a UF não tem
 * preço próprio) ou a sigla; `valores` pela chave da condição de pagamento (`a_vista` obrigatória;
 * chaves em `GET /status`; `null`/omitida nas demais = sem preço nessa condição). O 0 segue `priceValuesRule`:
 * `a_vista` 0 = grátis (ZC-35); nas demais, produto ativo é ignorado com o motivo e o inativo descarta o 0 (#54).
 */
export const externalProductPriceSchema = productPriceInputSchema.extend({
    /** `AAAA-MM-DD` (Brasília). Omitido ou passado = hoje (o passado é histórico); futuro fica agendado. */
    vigenteDesde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD").optional(),
})

export const externalProductSchema = z
    .object({
        /** SKU do produto (chave do produto na empresa; maiúsculas). */
        sku: z.string().trim().min(1).max(60).regex(/^\S+$/, "SKU sem espaços"),
        nome: z.string().trim().min(2).max(160),
        descricao: text,
        categoria: text,
        /** Unidade de venda (padrão `un`). */
        unidade: z.string().trim().max(10).optional(),
        /** Preço à vista de Todas as UFs a partir de hoje (legado; o mesmo que `precos` com `uf: "*"`). */
        preco: z.number().min(0).optional(),
        /** Preços por UF e condição de pagamento, com início de vigência; aplicados depois do `preco`. */
        precos: z.array(externalProductPriceSchema).min(1).max(100).optional(),
        /** Campos personalizados do produto, pela chave (lista em `GET /status`). Omitido não mexe; `null` limpa. */
        campos: z.record(z.string(), z.unknown()).optional(),
        /** Inativo não entra em novas ofertas nem em cotações (padrão `true`). */
        ativo: z.boolean().optional(),
    })
    .refine((product) => product.preco !== undefined || product.precos !== undefined, { message: "Informe preco ou precos", path: ["preco"] })
export type ExternalProduct = z.input<typeof externalProductSchema>

const externalDiscount = z.object({ tipo: z.enum(DISCOUNT_TYPES), valor: z.number().min(0) })

export const externalOfferSchema = z.object({
    /** Código da oferta no seu sistema (chave da oferta na empresa). */
    codigo: z.string().trim().min(1).max(60),
    nome: z.string().trim().min(2).max(160),
    descricao: text,
    /** Desativar = `false` (a oferta não é excluída). Padrão `true`. */
    ativa: z.boolean().optional(),
    /** `fim` nulo ou omitido = vigência indeterminada (sem término). */
    vigencia: z.object({ inicio: z.coerce.date(), fim: z.coerce.date().nullable().optional() }),
    /** `"todas"` ou os códigos das filiais no CRM. */
    filiais: z.union([z.literal("todas"), z.array(z.string().trim().min(1)).min(1)]).default("todas"),
    /**
     * Produtos da oferta pelo SKU (já cadastrados), cada um com `desconto` (vale em todas as UFs da
     * oferta, como antes) ou com `linhas` de preço por UF e condição de pagamento.
     */
    itens: z
        .array(
            z
                .object({
                    sku: z.string().trim().min(1).max(60),
                    /** Desconto do à vista em todas as UFs da oferta (equivale a uma linha `uf: "*"`). */
                    desconto: externalDiscount.optional(),
                    /**
                     * Linhas de preço por UF (`"*"` = Todas as UFs): na venda pela UF vale a linha dela ou a de
                     * `"*"`; sem nenhuma, o produto não está na oferta naquela UF.
                     */
                    linhas: z
                        .array(
                            z.object({
                                /** Sigla da UF ou `"*"` (Todas as UFs). */
                                uf: z.string().trim().toUpperCase().regex(/^(\*|[A-Z]{2})$/),
                                /** Desconto do à vista; omitido ou `null` = o à vista da tabela. */
                                desconto: externalDiscount.nullable().optional(),
                                /** Valor final de cada condição além do à vista, pela chave (`"6x": 255`), no mesmo sentido da condição (parcela ou total). Omitida = a da tabela. */
                                condicoes: z.record(z.string().trim().min(1).max(60), z.number().positive()).optional(),
                            }),
                        )
                        .min(1)
                        .max(28)
                        .optional(),
                })
                .refine((item) => item.desconto !== undefined || item.linhas !== undefined, { message: "Informe desconto ou linhas", path: ["desconto"] }),
        )
        .min(1)
        .max(200),
})
export type ExternalOffer = z.input<typeof externalOfferSchema>

const stockQuantity = z.number().min(0, "Informe uma quantidade a partir de 0").max(999_999_999, "Quantidade acima do limite")

/**
 * Saldo de estoque de um produto numa filial (issue #116). Só `disponivel` é obrigatório; nos demais,
 * omitido não mexe e `null` limpa. `previsaoChegada` acompanha o `emTransito`.
 */
export const externalStockSchema = z.object({
    /** SKU do produto (já cadastrado no CRM). */
    produto: z.string().trim().min(1).max(60),
    /** Código da filial no CRM. */
    filial: z.string().trim().min(1).max(20),
    disponivel: stockQuantity,
    reservado: stockQuantity.nullable().optional(),
    emTransito: stockQuantity.nullable().optional(),
    /** `AAAA-MM-DD` (Brasília). */
    previsaoChegada: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD").nullable().optional(),
    estoqueMinimo: stockQuantity.nullable().optional(),
})
export type ExternalStock = z.input<typeof externalStockSchema>
export type ExternalStockData = z.output<typeof externalStockSchema>

/**
 * Histórico de compras (issue #125): o agregado MENSAL de um cliente, produto e filial. Reenviar um
 * mês substitui esse mês inteiro daquela filial (todos os clientes e produtos).
 */
export const externalPurchaseSchema = z.object({
    /** CPF ou CNPJ do cliente (já cadastrado no CRM), em qualquer formato. */
    cliente: z.string().trim().min(11, "Informe o CPF ou CNPJ do cliente").max(20),
    /** SKU do produto (já cadastrado no CRM). */
    produto: z.string().trim().min(1).max(60),
    /** Código da filial no CRM. */
    filial: z.string().trim().min(1).max(20),
    /** Mês da compra, `AAAA-MM`. */
    mes: z.string().regex(MONTH_PATTERN, "Use AAAA-MM"),
    /** Quantidade comprada no mês, na unidade do produto (decimal aceito). */
    quantidade: z.number().positive("Informe uma quantidade maior que zero").max(999_999_999, "Quantidade acima do limite"),
    /** Dia da compra mais recente do cliente naquele produto e mês (opcional), `AAAA-MM-DD`: dentro de `mes` e não futuro. */
    ultimaCompra: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD")
        .describe("Dia da compra mais recente do cliente naquele produto e mês (opcional), AAAA-MM-DD.")
        .optional(),
})
export type ExternalPurchase = z.input<typeof externalPurchaseSchema>
export type ExternalPurchaseData = z.output<typeof externalPurchaseSchema>

/** Limite de itens por chamada da API de entrada (tempo da Vercel). */
export const INBOUND_BATCH_LIMIT = 1000

/** Corpo da API de entrada: um lote de itens; cada item é validado sozinho pelo motor. */
export const inboundBatchSchema = z.object({
    itens: z.array(z.unknown()).min(1, "Envie ao menos um item").max(INBOUND_BATCH_LIMIT, `Envie no máximo ${INBOUND_BATCH_LIMIT} itens por chamada`),
})

/** Entidades que a API de entrada recebe. */
export const INBOUND_ENTITIES = ["clientes", "produtos", "ofertas", "estoque", "historicoCompras"] as const
export type InboundEntity = (typeof INBOUND_ENTITIES)[number]

export const apiTokenInputSchema = z.object({
    nome: z.string().trim().min(2, "Informe ao menos 2 caracteres").max(60, "Máximo de 60 caracteres"),
    entidades: z.array(z.enum(INBOUND_ENTITIES)).min(1, "Escolha o que o token pode enviar"),
})
export type ApiTokenInput = z.input<typeof apiTokenInputSchema>

const empresasSchema = z
    .array(z.string().regex(/^[a-f0-9]{24}$/i, "Empresa inválida"))
    .min(1, "Escolha ao menos uma empresa")
    .transform((ids) => [...new Set(ids)])

/** Token do SISTEMA (Administração › Integrações › API do CRM): as mesmas entidades, em várias empresas escolhidas. */
export const systemApiTokenInputSchema = apiTokenInputSchema.extend({ empresas: empresasSchema })
export type SystemApiTokenInput = z.input<typeof systemApiTokenInputSchema>

/** Incluir/retirar empresas e mudar o que o token do sistema pode enviar (o valor do token não muda). */
export const systemApiTokenUpdateSchema = z.object({ empresas: empresasSchema, entidades: apiTokenInputSchema.shape.entidades })
export type SystemApiTokenUpdate = z.input<typeof systemApiTokenUpdateSchema>
