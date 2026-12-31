# Marketing — painel, diagnóstico e reconciliação (ZC-102, #205)

Ao reassinar os canais privados, trocar o responsável ou mover o lead, o painel reconsulta o recorte atual.
Os detalhes abertos acompanham a lista atualizada e fecham se o registro deixar de estar disponível.

`/{empresa}/marketing` abre `visao-geral`; as outras abas são `diagnostico` e `reconciliacao`.
Menu, tela, API e descoberta pelo assistente exigem **marketing.view e funnel.view**. A empresa vem
do slug (404 indistinguível). Intersecte filial e carteira das duas folhas antes de agrupar. Plano
com Marketing zero ou módulo desligado impede a consulta, sem impedir revogação ou eliminação.

## Resultados

GET autenticado em `/api/[slug]/marketing/`: `dashboard`, `dashboard/options`, `dashboard/leads`,
`diagnostics`, `reconciliations` e `reconciliations/[id]`. `dashboard/schemas.ts` contém os filtros
validados; listas de 25. A URL mantém o período de entrada em Brasília (30 dias por padrão),
primeira ou última origem conhecida, campanha da interação publicitária, regional, filial, responsável,
plataforma, canal, destino, etapa comercial e modo. Diagnóstico também filtra evento, situação, motivo e recuperação.
A tendência compara entradas até o mesmo horário em Brasília. Os demais indicadores omitem a variação
porque as coortes têm tempos de maturação diferentes. Resultados acompanham a coorte até o corte, inclusive quando
o evento acontece depois da entrada. O filtro de envio exige correspondência na mesma entrega.

- Um lead sobrevivente por oportunidade. Venda exige etapa convertida e cotação aceita. O total aceito
  é agrupado por moeda somente no alcance de `quotes.view`. Conversão e origem desconhecida dividem
  pelo total da coorte; sem base, taxa indisponível. Origem restrita fica separada.
- Em Configurações › Marketing › Conversões, `marketing.configure` com alcance de empresa grava
  `indicadores` no PATCH versionado das configurações. Selecione eventos de entrada em coluna para
  qualificados e compromissos para demonstrações. Conte uma única vez as ocorrências vigentes das
  definições selecionadas, com `agenda.own` e compromisso agendado visível. Sem escolha não há medida.
- Sem atendimento: aberto sem saída humana ou do agente registrada desde a entrada, excluindo celular,
  campanhas e falhas. Só metadados. Sem `conversations.view` ou com evidência insuficiente, indique a lacuna.
- O detalhe reutiliza jornada e conversões. Atualizações privadas invalidam o cache da empresa. Nunca
  use corpo da mensagem, token, identificador de clique ou resposta bruta na interface ou nos eventos.

## Entrega e recuperação

Registro, avaliação, tentativas, transmissão, aceite, processamento e atribuição individual são distintos.
Simulação e validação externa não contam como envio real. O aceite de lote identificado no Google pode
coexistir com falha posterior. A confirmação de recuperação usa `marketing.manage_sends`, a revisão e
as permissões da ficha. Meta exige `situacao` e `tentativas`; Google exige `tentativa` da leitura e, em
incerteza, `confirmarIncerto`. Resultado incerto da Meta continua no fluxo de conferência por tentativa.
A gravação condicional solicita nova avaliação no mesmo modo. Não confirma a entrega.
No Google, conta e ação precisam coincidir mesmo antes do primeiro lote; vínculo e versão são
conferidos quando gravados. O indicador de recuperação só admite falha repetível com resposta da
Meta ou recusa do lote do Google, uma vez por entrega. Falha interna, conexão recusada antes do envio
(mesmo após esgotar as tentativas) e falha posterior ao aceite ficam fora.
O alerta de queda usa a revisão gravada na saída da Meta. Revisão desconhecida ou diferente impede comparação.

## Conferência semanal

`marketing-reconciliacao` (segunda, 06h, Brasília) reserva por empresa e semana encerrada em
`marketing_reconciliations`. A migração `marketing-dashboard` aguarda o índice único. Lotes de 200,
cursor, token e prazo permitem continuação pela rotina de conversões. Reinício ou reserva vencida
interrompe e libera a execução; erro fica registrado. A rodada semanal revisita semanas retidas para
incorporar correções. Falha na liberação inicial é registrada e repetida pela rotina sem travar os agendadores.
Semana vazia pode ser completa. Sem transmissão ou com cobertura insuficiente, a execução é parcial e guarda o motivo.
O histórico informa o intervalo de coleta por lotes (`coletaInicio` e `coletaFim`) e a conclusão
separadamente. Em caso de erro ou interrupção, `fimTentativa` informa o horário da falha ou
interrupção em Brasília no cartão, sem marcar a conferência como concluída.
Na retomada, os lotes já gravados preservam o estado observado na leitura original;
um aceite posterior à leitura de um lote só entra em nova conferência ou recálculo. A origem `coleta`
usa os agregados salvos, com os mesmos motivos e avisos do Google e do Pixel usados no recálculo.
Se filtros, escopos, retenção ou execução
incompleta impedirem a leitura do agregado, mostra o recálculo autorizado separado, com data e situação próprias.
A rotina não envia conversões. Ausência de atribuição individual ou fuso externo
é informada. O detalhe mostra a janela do vínculo quando conhecida, avisos do Pixel e do Google e o
maior tempo entre transmissão e conclusão. Retenção da jornada rege o agregado, a das evidências rege lotes e tentativas. Revogação e
eliminação invalidam os agregados para recálculo.
