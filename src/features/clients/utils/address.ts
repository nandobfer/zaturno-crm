import type { ClientAddressDto } from "../types"

/** Endereço numa linha: logradouro (com o número), complemento, bairro e CEP formatado. */
export function formatAddress(endereco: ClientAddressDto | null): string | null {
    if (!endereco?.logradouro) return null
    const cep = /^\d{8}$/.test(endereco.cep) ? `CEP ${endereco.cep.slice(0, 5)}-${endereco.cep.slice(5)}` : ""
    return [endereco.logradouro, endereco.complemento, endereco.bairro, cep].filter(Boolean).join(" · ")
}
