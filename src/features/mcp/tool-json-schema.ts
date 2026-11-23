import { z } from "zod"

/**
 * Regra ÚNICA de conversão do schema de entrada das ferramentas para JSON Schema: o servidor MCP (`toolDescriptor`)
 * e o Agente Assistente (`runner.ts`) usam esta função, para não divergirem. Datas (`z.coerce.date()`) não têm
 * equivalente em JSON Schema: viram string `date-time`; outro tipo sem equivalente vira `{}`. A validação continua
 * no Zod (`toolInputSchema(...).safeParse`), que converte a string ISO em `Date`. Módulo puro (só Zod).
 */

const DATE_DESCRIPTION = "Data e hora em ISO 8601 (ex.: 2026-11-23T14:00:00-03:00)"

export function toolJsonSchema(schema: z.ZodType): Record<string, unknown> {
    const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, {
        io: "input",
        unrepresentable: (ctx) => (ctx.zodSchema._zod.def.type === "date" ? { type: "string", format: "date-time", description: DATE_DESCRIPTION } : "any"),
    }) as Record<string, unknown>
    void _ignored
    return rest
}
