import { z } from "zod"
import { STOCK_STATUSES } from "./constants"

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido")

/** Tela Estoque: busca, filiais (colunas), categorias e situação. Os mesmos nomes ficam no link da página. */
export const stockListQuerySchema = z.object({
    busca: z.string().trim().max(120).optional(),
    filial: z.array(objectId).max(100).optional(),
    categoria: z.array(z.string().trim().max(60)).optional(),
    situacao: z.array(z.enum(STOCK_STATUSES)).optional(),
})
export type StockListQuery = z.infer<typeof stockListQuerySchema>

/** Estoque de produtos: pelos ids (até 200) ou pela busca; `clienteId` põe a filial do cliente primeiro. */
export const stockLookupQuerySchema = z.object({
    productIds: z.array(objectId).max(200).optional(),
    busca: z.string().trim().max(120).optional(),
    clienteId: objectId.optional(),
})
export type StockLookupQuery = z.infer<typeof stockLookupQuerySchema>
