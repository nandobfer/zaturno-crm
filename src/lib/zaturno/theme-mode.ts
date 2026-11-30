import { resolveThemeMode, type ThemeMode } from "@nandobfer/integracoes/tema";
import type { NavAppearance } from "./nav-appearance";

/**
 * Modo de cada pessoa (ZC-79): só Claro e Escuro, pelo módulo `/tema` da `@nandobfer/integracoes` (tipo, leitura,
 * atributos do `<html>`, gravação e o hook `useThemeMode` de `/tema/react`). Aqui fica o que é do Zaturno:
 * - a chave `sp-theme-mode` (a mesma do DS, para quem já escolheu continuar com a escolha);
 * - a migração do antigo "Padrão" (`default`): vira `light`, porque o Claro passou a ser o visual do Padrão
 *   (conteúdo claro, barra e menu na cor da marca). O Claro neutro de antes deixou de existir.
 * Quem não escolheu (ou tem valor inválido guardado) abre no Escuro (ZC-3).
 */

export type { ThemeMode } from "@nandobfer/integracoes/tema";

/** Onde o tema fica guardado (localStorage e cookie, para o servidor já renderizar certo). */
export const themeModeStorageKey = "sp-theme-mode";

/** Valor guardado antes da ZC-79 que ainda vale: o "Padrão" virou o Claro. */
const LEGACY_DEFAULT_MODE = "default";

/** Valor do cookie → modo válido: o antigo `default` vira `light`; qualquer outra coisa inválida, o Escuro. */
export function resolveStoredThemeMode(value: string | null | undefined): ThemeMode {
  return resolveThemeMode(value === LEGACY_DEFAULT_MODE ? "light" : value);
}

/** Fundo da barra superior e do menu lateral em cada tema (appearance do Shell). */
export const themeModeAppearance: Record<ThemeMode, NavAppearance> = { light: "brand", dark: "dark" };

/** Tema do conteúdo (data-theme do <html>) em cada modo. */
export const themeModeColorScheme: Record<ThemeMode, "light" | "dark"> = { light: "light", dark: "dark" };

/**
 * Script que regrava o antigo `default` como `light` neste navegador (localStorage e o cookie de um ano), antes de
 * qualquer leitura do modo guardado. Não mexe no `<html>`: o servidor já renderizou o Claro pelo cookie, e o
 * `themeModeScript` da lib (página offline) vem depois e lê o valor já migrado.
 * No layout raiz, vai num `<Script strategy="beforeInteractive">`; na página offline, antes do `themeModeScript`.
 */
export function legacyThemeModeScript(storageKey = themeModeStorageKey) {
  const key = JSON.stringify(storageKey);
  const legacy = JSON.stringify(LEGACY_DEFAULT_MODE);
  return `(function(){try{var k=${key};var c=document.cookie.split("; ").indexOf(k+"="+${legacy})>=0;if(localStorage.getItem(k)===${legacy}||c){localStorage.setItem(k,"light");document.cookie=k+"=light; path=/; max-age=31536000; samesite=lax";}}catch(e){}})();`;
}
