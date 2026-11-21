import type { NavAppearance } from "./nav-appearance";

/**
 * Tema escolhido pela pessoa no pé do menu lateral:
 * - default (Padrão): conteúdo claro, barra e menu na cor da marca (a do whitelabel, quando houver);
 * - light (Claro): conteúdo claro, barra e menu neutros;
 * - dark (Escuro): tudo escuro.
 */
export type ThemeMode = "default" | "light" | "dark";

export const themeModes: readonly ThemeMode[] = ["default", "light", "dark"];

/** Quem não escolheu (ou tem valor inválido guardado) abre no Escuro (ZC-3). */
export const defaultThemeMode: ThemeMode = "dark";

/** Onde o tema fica guardado (localStorage e cookie, para o servidor já renderizar certo). */
export const themeModeStorageKey = "sp-theme-mode";

export const isThemeMode = (value: unknown): value is ThemeMode => typeof value === "string" && (themeModes as readonly string[]).includes(value);

/** Fundo da barra superior e do menu lateral em cada tema (appearance do Shell). */
export const themeModeAppearance: Record<ThemeMode, NavAppearance> = { default: "brand", light: "neutral", dark: "dark" };

/** Tema do conteúdo (data-theme do <html>) em cada tema: Padrão e Claro são claros. */
export const themeModeColorScheme: Record<ThemeMode, "light" | "dark"> = { default: "light", light: "light", dark: "dark" };

/** Aplica o tema no <html>: data-theme-mode, data-theme e color-scheme. */
export function applyThemeMode(mode: ThemeMode, root: HTMLElement = document.documentElement) {
  const scheme = themeModeColorScheme[mode];
  root.dataset.themeMode = mode;
  root.dataset.theme = scheme;
  root.style.colorScheme = scheme;
}

/** Guarda o tema neste navegador: localStorage e um cookie de um ano (para o servidor ler). */
export function storeThemeMode(mode: ThemeMode, storageKey = themeModeStorageKey) {
  try {
    window.localStorage.setItem(storageKey, mode);
  } catch {
    // Sem armazenamento: o tema vale só nesta página.
  }
  document.cookie = `${storageKey}=${mode}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * Script para o <head>, antes de qualquer conteúdo: aplica o tema guardado antes de pintar a página,
 * sem piscar o Escuro para quem usa Padrão ou Claro. Valor inválido ou ausente vira o Escuro.
 * Use com <script dangerouslySetInnerHTML={{ __html: themeModeScript() }} />.
 */
export function themeModeScript(storageKey = themeModeStorageKey) {
  const key = JSON.stringify(storageKey);
  return `(function(){try{var m=localStorage.getItem(${key});if(m!=="light"&&m!=="default")m="dark";var s=m==="dark"?"dark":"light";var r=document.documentElement;r.dataset.themeMode=m;r.dataset.theme=s;r.style.colorScheme=s;}catch(e){}})();`;
}
