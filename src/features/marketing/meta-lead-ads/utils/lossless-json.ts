/** Texto entre aspas (devolvido intacto) ou um número inteiro/decimal do JSON. */
const STRING_OR_NUMBER = /"[^"\\]*(?:\\.[^"\\]*)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g
const INTEGER = /^-?\d+$/

/**
 * `JSON.parse` que mantém os ids da Meta exatos: inteiro acima de `Number.MAX_SAFE_INTEGER` vira texto com os mesmos
 * dígitos, porque a conversão para `number` trocaria os últimos. Lança o mesmo `SyntaxError` em JSON inválido.
 */
export function parseLosslessJson(raw: string): unknown {
    return JSON.parse(raw.replace(STRING_OR_NUMBER, (token) => (INTEGER.test(token) && !Number.isSafeInteger(Number(token)) ? `"${token}"` : token)))
}
