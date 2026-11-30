import * as logging from "@/lib/logger"

/**
 * Logger do CRM para as leituras dos módulos da biblioteca feitas fora da central (página pública, guia da tela; ZC-76).
 * Lido na hora do log (import em namespace): quem dubla `@/lib/logger` só com `loggerFor` continua carregando o módulo.
 */
export const moduleFallbackLogger = {
    info: (obj: unknown, msg?: string) => logging.loggerFor({}).info(obj as object, msg),
    warn: (obj: unknown, msg?: string) => logging.loggerFor({}).warn(obj as object, msg),
    error: (obj: unknown, msg?: string) => logging.loggerFor({}).error(obj as object, msg),
}
