/** As permissões que a chave de API precisa ter (ZC-23): lista fixa, exibida para quem configura. */
export function PaymentsPermissionsHint({ permissions }: { permissions: readonly string[] }) {
    return (
        <div className="flex flex-col gap-100" data-testid="payments-permissions">
            <p className="text-body-small text-subtle">
                Crie a chave da API v2 com estas permissões. O Modo Teste e a Produção usam chaves, produtos, clientes e webhooks separados.
            </p>
            <ul className="flex flex-wrap gap-075" aria-label="Permissões da chave">
                {permissions.map((permission) => (
                    <li key={permission} className="rounded-sm bg-neutral px-075 py-025 font-mono text-body-small text-default">
                        {permission}
                    </li>
                ))}
            </ul>
        </div>
    )
}
