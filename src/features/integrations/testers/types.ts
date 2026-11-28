/**
 * Teste de conexão de uma integração: o contrato da central `@nandobfer/integracoes` (resolve com a mensagem de
 * sucesso, ou com `warnResult` quando está acessível com restrição; lança com uma mensagem acionável em pt-BR).
 */
export {
    describeFetchError,
    fail,
    IntegrationTestError,
    stepSignal,
    warnResult,
    type IntegrationTester,
    type TestEmit,
    type TesterContext,
    type TesterResult,
    type TesterWarning,
} from "@nandobfer/integracoes/server"
