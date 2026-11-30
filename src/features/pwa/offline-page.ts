import { derivePlatformTheme } from "@/lib/platform-theme/derive"
import { pwaThemeColors } from "@/lib/platform-theme/pwa"
import { themeModeScript } from "@nandobfer/integracoes/tema"
import { legacyThemeModeScript, themeModeStorageKey } from "@/lib/zaturno/theme-mode"
import type { PlatformLogoImages } from "@/features/platform-theme/services/platform-logo-image"

/**
 * Página offline do app instalável (ZC-49): HTML autossuficiente (estilo, logos e scripts embutidos), guardado pelo
 * service worker e mostrado quando uma navegação falha sem rede. Cores da integração Tema nos temas claro e escuro,
 * no tema escolhido pela pessoa (mesmo `localStorage` da interface). Só hex calculados e data URIs PNG entram no HTML.
 */

export const OFFLINE_TITLE = "Você está sem conexão"
export const OFFLINE_MESSAGE = "Assim que a internet voltar, o Zaturno continua de onde você parou."
export const OFFLINE_RETRY = "Tentar novamente"

const SAFE_HEX = /^#[0-9a-f]{6}$/i
const SAFE_DATA_URI = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/

const hex = (value: string) => (SAFE_HEX.test(value) ? value : "#000000")
const dataUri = (value: string | null) => (value && SAFE_DATA_URI.test(value) ? value : null)

function themeVars(primaria: string | null, scheme: "light" | "dark"): string {
    const theme = derivePlatformTheme(primaria)
    const vars = {
        "--bg": theme.neutrals["elevation-surface"][scheme],
        "--text": theme.neutrals.text[scheme],
        "--text-subtle": theme.neutrals["text-subtle"][scheme],
        "--brand": theme.brand[scheme].bold,
        "--on-brand": theme.neutrals["text-inverse"][scheme],
    }
    return Object.entries(vars)
        .map(([name, value]) => `${name}: ${hex(value)};`)
        .join(" ")
}

function logoMarkup(logos: PlatformLogoImages): string {
    const main = dataUri(logos.logoNome)
    if (!main) return `<p class="wordmark">Zaturno</p>`
    const light = dataUri(logos.logoNomeClaro)
    return [
        `<img class="logo logo-on-dark" src="${main}" alt="Zaturno" width="240">`,
        light ? `<img class="logo logo-on-light" src="${light}" alt="Zaturno" width="240">` : `<img class="logo logo-on-light darken" src="${main}" alt="Zaturno" width="240">`,
    ].join("")
}

export function offlinePageHtml({ primaria, logos }: { primaria: string | null; logos: PlatformLogoImages }): string {
    const colors = pwaThemeColors(primaria)
    const themeColors = JSON.stringify({ light: hex(colors.light), dark: hex(colors.dark) })
    return `<!doctype html>
<html lang="pt-BR" data-theme="dark" data-theme-mode="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="${hex(colors.dark)}">
<title>Sem conexão · Zaturno</title>
<script>${legacyThemeModeScript(themeModeStorageKey)}${themeModeScript(themeModeStorageKey)}(function(){try{var c=${themeColors};var m=document.querySelector('meta[name="theme-color"]');var t=c[document.documentElement.dataset.themeMode];if(m&&t)m.setAttribute("content",t);}catch(e){}})();</script>
<style>
[data-theme="dark"] { ${themeVars(primaria, "dark")} color-scheme: dark; }
[data-theme="light"] { ${themeVars(primaria, "light")} color-scheme: light; }
* { box-sizing: border-box; }
html, body { margin: 0; min-height: 100%; }
body { min-height: 100dvh; display: flex; align-items: center; justify-content: center; background: var(--bg); color: var(--text); font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; padding: calc(24px + env(safe-area-inset-top)) calc(24px + env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) calc(24px + env(safe-area-inset-left)); }
main { width: 100%; max-width: 420px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 16px; }
.logo { height: auto; max-width: 240px; margin-bottom: 16px; }
.darken { filter: brightness(0); }
[data-theme="dark"] .logo-on-light, [data-theme="light"] .logo-on-dark { display: none; }
.wordmark { margin: 0 0 16px; font-size: 28px; font-weight: 700; letter-spacing: 0.02em; }
h1 { margin: 0; font-size: 22px; line-height: 1.3; }
p { margin: 0; color: var(--text-subtle); font-size: 15px; line-height: 1.5; }
button { margin-top: 8px; min-height: 44px; padding: 0 24px; border: 0; border-radius: 8px; background: var(--brand); color: var(--on-brand); font: inherit; font-weight: 600; cursor: pointer; }
button:focus-visible { outline: 2px solid var(--brand); outline-offset: 3px; }
</style>
</head>
<body>
<main>
${logoMarkup(logos)}
<h1>${OFFLINE_TITLE}</h1>
<p>${OFFLINE_MESSAGE}</p>
<button type="button" id="retry">${OFFLINE_RETRY}</button>
</main>
<script>document.getElementById("retry").addEventListener("click",function(){location.reload();});window.addEventListener("online",function(){location.reload();});</script>
</body>
</html>
`
}
