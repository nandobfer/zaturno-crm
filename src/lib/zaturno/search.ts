/*
 * Busca por texto igual em todo o design system (Combobox, CommandPalette, página de Ícones):
 * sem acento, sem diferença de maiúsculas e ignorando espaços e hífens.
 */

/** "Ícones" e "icones" viram o mesmo texto. */
export const normalizeSearch = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");

const compact = (text: string) => text.replace(/[\s-]+/g, "");

/**
 * O texto contém a busca? Sem acento, sem maiúsculas e também sem espaços e hífens:
 * "SquareKanban", "square-kanban" e "square kanban" acham o mesmo item. Busca vazia aceita tudo.
 */
export function matchesSearch(text: string, query: string) {
  const q = normalizeSearch(query.trim());
  if (!q) return true;
  const t = normalizeSearch(text);
  return t.includes(q) || compact(t).includes(compact(q));
}
