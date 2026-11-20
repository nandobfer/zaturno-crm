/**
 * Estilo da barra superior e do menu lateral: neutral (superfície clara), brand (fundo na cor da marca,
 * a do whitelabel quando houver) ou dark (neutro escuro). Os valores vêm de @repo/tokens (navigation.css).
 */
export type NavAppearance = "neutral" | "brand" | "dark";

/** O tema padrão: barra superior e menu lateral na cor da marca. */
export const defaultNavAppearance: NavAppearance = "brand";

export const navAppearances: readonly NavAppearance[] = ["neutral", "brand", "dark"];

export const isNavAppearance = (value: unknown): value is NavAppearance =>
  typeof value === "string" && (navAppearances as readonly string[]).includes(value);

/** Atributos do trecho: com fundo próprio, ele é escuro (data-theme) e troca superfície, hover e seleção. */
export function navAppearanceAttributes(appearance: NavAppearance = "neutral") {
  if (appearance === "neutral") return {};
  return { "data-theme": "dark", "data-nav-appearance": appearance } as const;
}
