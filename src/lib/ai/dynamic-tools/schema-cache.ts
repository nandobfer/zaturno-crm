/**
 * Conversão de schema sob demanda, guardada por processo. Com centenas de ferramentas no `ToolSet`, converter todas a
 * cada turno é custo fixo à toa: o schema só é pedido quando a ferramenta vai ao provedor ou valida uma chamada.
 *
 * A chave precisa mudar quando o schema muda: nome da ferramenta para as do app (o código só muda com deploy) e
 * `servidor:sincronização:nome` para as de servidores externos. A falha não é guardada: a próxima chamada tenta de novo.
 */

const cache = new Map<string, Record<string, unknown>>()
/** Teto de segurança: servidores externos ressincronizados geram chaves novas. */
const MAX_ENTRIES = 5000

export function cachedSchema(key: string, convert: () => Record<string, unknown>): Record<string, unknown> {
    const hit = cache.get(key)
    if (hit) return hit
    const schema = convert()
    if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string)
    cache.set(key, schema)
    return schema
}

/** Só para testes. */
export function clearSchemaCache(): void {
    cache.clear()
}
