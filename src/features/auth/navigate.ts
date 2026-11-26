/**
 * Navegação com recarga completa: a sessão do navegador (SessionProvider) nasce já autenticada. Substitui a entrada
 * atual (ZC-59, como o `router.replace` da entrada do Opex): a tela de entrada não fica no histórico, e o voltar não
 * cai nela — com sessão, o middleware a mandaria de volta para o app, prendendo a pessoa num laço.
 */
export function navigateTo(url: string) {
    window.location.replace(url)
}
