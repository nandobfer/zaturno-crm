import { z } from "zod"
import { destinationProblem, macroProblem } from "./builder"
import { LINK_FIELD_LABELS, LINK_FIELDS, LINK_PARAMS, LINK_PLATFORMS, type LinkField } from "./constants"

const text = z.string().trim().max(200, "Use no máximo 200 caracteres").default("")
const fields = Object.fromEntries(LINK_FIELDS.map((field) => [field, text.describe(`${LINK_FIELD_LABELS[field]} (${LINK_PARAMS[field]}); vazio mantém o do destino`)])) as Record<LinkField, typeof text>

export const linkSchema = z
    .strictObject({
        destino: z.string().trim().min(1, "Informe a página de destino").max(2000).describe("Página de destino, com http ou https"),
        plataforma: z.enum(LINK_PLATFORMS).describe("google e meta aceitam as macros da plataforma"),
        ...fields,
    })
    .superRefine((value, ctx) => {
        const destination = destinationProblem(value.destino)
        if (destination) ctx.addIssue({ code: "custom", path: ["destino"], message: destination })
        for (const field of LINK_FIELDS) {
            const problem = macroProblem(value.plataforma, value[field])
            if (problem) ctx.addIssue({ code: "custom", path: [field], message: problem })
        }
        if (!LINK_FIELDS.some((field) => value[field])) ctx.addIssue({ code: "custom", path: ["origem"], message: "Preencha ao menos um parâmetro" })
    })
export type LinkFormInput = z.input<typeof linkSchema>
export type LinkFormData = z.output<typeof linkSchema>
