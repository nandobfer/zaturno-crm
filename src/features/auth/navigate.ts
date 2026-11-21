/** Navegação com recarga completa: a sessão do navegador (SessionProvider) nasce já autenticada. */
export function navigateTo(url: string) {
    window.location.assign(url)
}
