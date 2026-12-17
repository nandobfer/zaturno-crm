import { ASSISTANT_RENAMED_TOOLS, ASSISTANT_RETIRED_TOOLS } from "./constants"

/**
 * Nomes de ferramentas aposentados na ZC-91 (módulo PURO, lido na leitura e na gravação da configuração do assistente).
 * O nome trocado leva a política salva para a ferramenta substituta (`tela_elementos_listar` desligada continua
 * desligada como `tela_consultar`); um ajuste explícito com o nome novo tem precedência. O nome só retirado
 * (`ferramentas_carregar`) sai. Assim a configuração antiga nem reativa uma ferramenta desligada nem dá 400 ao salvar.
 */
export function normalizeRetiredAssistantTools<T extends { disabledTools: string[]; confirmationOverrides: Record<string, boolean> }>(settings: T): T {
    const retired = new Set(ASSISTANT_RETIRED_TOOLS)
    const renamed = ASSISTANT_RENAMED_TOOLS as Readonly<Record<string, string>>
    const disabledTools = [...new Set(settings.disabledTools.flatMap((name) => (renamed[name] ? [renamed[name]] : retired.has(name) ? [] : [name])))]
    const confirmationOverrides: Record<string, boolean> = {}
    for (const [name, value] of Object.entries(settings.confirmationOverrides)) if (!retired.has(name)) confirmationOverrides[name] = value
    for (const [legacy, current] of Object.entries(renamed)) {
        if (legacy in settings.confirmationOverrides && !(current in settings.confirmationOverrides)) confirmationOverrides[current] = settings.confirmationOverrides[legacy]!
    }
    return { ...settings, disabledTools, confirmationOverrides }
}
