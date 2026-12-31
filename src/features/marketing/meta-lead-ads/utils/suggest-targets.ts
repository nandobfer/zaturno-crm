import type { FixedTarget } from "../constants"

/** Tipos padronizados da Meta com sentido único no CRM; pergunta personalizada nunca é adivinhada pelo texto. */
const BY_TYPE: Readonly<Record<string, FixedTarget>> = { FULL_NAME: "nome", PHONE: "celular", EMAIL: "email", CITY: "cidade", STATE: "uf", COMPANY_NAME: "razaoSocial" }

export function suggestTargets(questions: ReadonlyArray<{ chave: string; tipo: string }>): Array<{ pergunta: string; destino: FixedTarget }> {
    const used = new Set<FixedTarget>()
    return questions.flatMap(({ chave, tipo }) => {
        const destino = BY_TYPE[tipo]
        if (!destino || used.has(destino)) return []
        used.add(destino)
        return [{ pergunta: chave, destino }]
    })
}
