import { z } from "zod"

/** Cor primária da plataforma (`#RRGGBB`); `null` volta à cor de fábrica. Mesmo schema na tela e na API. */
export const platformThemeColorSchema = z
    .object({
        primaria: z
            .string()
            .trim()
            .regex(/^#[0-9a-fA-F]{6}$/, "Informe a cor no formato #RRGGBB")
            .transform((value) => value.toUpperCase())
            .nullable(),
        version: z.number().int().min(0),
    })
    .strict()

export type PlatformThemeColorInput = z.input<typeof platformThemeColorSchema>
export type PlatformThemeColorValues = z.output<typeof platformThemeColorSchema>
