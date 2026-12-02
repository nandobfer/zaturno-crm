/** Tipos mínimos do SDK do JavaScript da Meta usados pelo Cadastro incorporado (ZC-81). */

interface FacebookAuthResponse {
    code?: string
    accessToken?: string
    userID?: string
}

interface FacebookLoginResponse {
    authResponse: FacebookAuthResponse | null
    status?: string
}

interface FacebookSdk {
    init(options: { appId: string; autoLogAppEvents?: boolean; xfbml?: boolean; version: string }): void
    login(callback: (response: FacebookLoginResponse) => void, options: Record<string, unknown>): void
}

interface Window {
    FB?: FacebookSdk
    fbAsyncInit?: () => void
}
