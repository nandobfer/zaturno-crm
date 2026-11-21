import { randomInt } from "node:crypto"
import { compare, hash } from "bcryptjs"

/** Custo do bcrypt (mesmo do dndicas). */
export const PASSWORD_HASH_COST = 12

/** Alfabeto da senha temporária: sem caracteres ambíguos (0/O, 1/l/I). */
const TEMPORARY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"
export const TEMPORARY_PASSWORD_LENGTH = 12

export function hashPassword(password: string): Promise<string> {
    return hash(password, PASSWORD_HASH_COST)
}

export async function verifyPassword(password: string, passwordHash: string | null | undefined): Promise<boolean> {
    if (!password || !passwordHash) return false
    return compare(password, passwordHash)
}

/** Senha aleatória para o cadastro em lote (exibida uma única vez ao administrador). */
export function generateTemporaryPassword(length = TEMPORARY_PASSWORD_LENGTH): string {
    let value = ""
    for (let i = 0; i < length; i++) value += TEMPORARY_ALPHABET[randomInt(TEMPORARY_ALPHABET.length)]
    return value
}
