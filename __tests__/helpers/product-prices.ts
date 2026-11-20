/** `precos[]` de um produto só com o preço base de "Todas as UFs", vigente desde sempre. */
export const basePrices = (valor: number) => [{ uf: '*', vigenteDesde: new Date(0), valores: { a_vista: valor }, importacaoId: null }]
