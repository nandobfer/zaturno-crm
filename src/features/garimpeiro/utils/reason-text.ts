/**
 * Igualdade de texto entre motivos de desqualificação: o texto inteiro, sem diferenciar maiúsculas, com os caracteres
 * especiais escapados. É a mesma regra no "Desqualificar" do funil e no cadastro manual (ZC-52).
 */
export const reasonTextRegex = (texto: string) => new RegExp(`^${texto.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i")
