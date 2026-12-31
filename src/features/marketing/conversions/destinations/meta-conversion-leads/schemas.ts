import { z } from "zod"
import { credentialField, connectionRevisionSchema } from "../meta-whatsapp/schemas"
export { connectionRevisionSchema, connectionActivateSchema, connectionReconnectSchema } from "../meta-whatsapp/schemas"
const id = z.string().regex(/^[a-f0-9]{24}$/, "Escolha um registro válido")
const fields = {
    nome: z.string().trim().min(2, "Informe um nome").max(80),
    datasetId: z
        .string()
        .trim()
        .regex(/^[1-9]\d*$/, "Informe o número do conjunto de dados"),
    formularios: z
        .array(id)
        .min(1, "Escolha um formulário")
        .refine((a) => new Set(a).size === a.length, "Formulário repetido"),
    etapas: z
        .array(z.strictObject({ eventoId: id, nome: z.string().trim().min(1, "Informe o estágio").max(100) }))
        .min(1, "Escolha o recebimento inicial")
        .refine((a) => new Set(a.map((e) => e.eventoId)).size === a.length && new Set(a.map((e) => e.nome.toLowerCase())).size === a.length, "Use eventos e nomes distintos"),
}
export const connectionCreateSchema = z.strictObject({ ...fields, credencial: credentialField })
export const connectionUpdateSchema = connectionRevisionSchema.extend(fields)
export const connectionTestSchema = connectionRevisionSchema.extend({
    recebimentoId: id.describe("Identificador interno do recebimento de teste da Meta"),
    codigoTeste: z
        .string()
        .trim()
        .regex(/^TEST[A-Za-z0-9]+$/, "Use o código da aba Testar eventos"),
})
export const metaSimulateSchema = z.strictObject({ conexaoId: id })
export type ConnectionTestInput = z.infer<typeof connectionTestSchema>
