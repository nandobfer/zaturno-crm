import { z } from "zod"
import { IMPORTANCE_LEVELS } from "./constants"

/** Configurações › Carteira › Importância: o MESMO schema na API e no formulário. */

const cutSchema = (label: string) =>
    z
        .number({ error: `Informe o corte de ${label}` })
        .int("Use um número inteiro")
        .min(1, "O corte deve ser de pelo menos 1%")
        .max(100, "O corte deve ser de no máximo 100%")

export const importanceSettingsSchema = z
    .object({
        corteAlta: cutSchema("Alta"),
        corteMedia: cutSchema("Média"),
        /** Ordem Prioridade da Minha carteira: clientes com tarefa atrasada no topo. */
        atrasadasPrimeiro: z.boolean(),
    })
    .refine((value) => value.corteMedia > value.corteAlta, { message: "O corte de Média deve ser maior que o de Alta", path: ["corteMedia"] })
export type ImportanceSettingsInput = z.infer<typeof importanceSettingsSchema>

/** Filtro "Importância" (várias opções) de Clientes e da Minha carteira. */
export const importanceFilterSchema = z.array(z.enum(IMPORTANCE_LEVELS)).optional()
