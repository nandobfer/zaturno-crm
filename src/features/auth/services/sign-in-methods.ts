/**
 * Métodos de entrada efetivos (ZC-71) — módulo PURO, usado pelo Auth.js, pela tela de entrada e pelo card da
 * integração Autenticação. Ao menos um fica ligado: sem o Google utilizável, e-mail e senha não desligam.
 */
export function effectiveSignInMethods(input: { emailPasswordEnabled?: boolean; googleEnabled?: boolean; googleConfigured: boolean }): { emailPassword: boolean; google: boolean } {
    const google = input.googleEnabled !== false && input.googleConfigured
    const emailPassword = input.emailPasswordEnabled !== false || !google
    return { emailPassword, google }
}
