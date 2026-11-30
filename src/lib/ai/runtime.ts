/**
 * O módulo `/ia` da biblioteca lê as integrações (chaveiro, configuração, situação) pela central do CRM: ela precisa
 * estar criada antes da primeira chamada (ZC-75). A central sobe uma vez por processo, no primeiro import do runtime.
 */
export async function iaReady(): Promise<void> {
    await import("@/lib/integrations/runtime")
}
