import { defineConfig } from "vitest/config"
import path from "path"

export default defineConfig({
    test: {
        include: ["__tests__/**/*.test.ts", "__tests__/**/*.test.tsx"],
        environment: "node",
        globals: true,
        hookTimeout: 30000,
        // O primeiro teste de cada arquivo paga o carregamento do grafo de módulos (a central de integrações agora
        // importa as bibliotecas); no runner de 2 vCPU do CI, 5 s não bastam em alguns arquivos.
        testTimeout: 15000,
        setupFiles: ["__tests__/setup.ts"],
        // Explícito de propósito: o CI já rodou a suíte inteira em série porque o default
        // antigo era `numCPUs - 1` (1 worker no runner de 2 vCPU do GitHub). `100%` usa
        // todos os núcleos disponíveis — 2 no CI, todos na máquina do dev.
        maxWorkers: "100%",
        // `isolate: false` foi medido e recusado: reusa o worker entre arquivos, mas o estado de
        // módulo vaza (mocks, caches, singleton do Pusher) e 117 de 328 arquivos falham. Não
        // religue sem antes tornar a suíte inteira livre de estado compartilhado.
        //
        // Ambiente de DOM: use `@vitest-environment happy-dom` (padrão nos testes de UI, ~2x mais
        // rápido para montar que o jsdom). Os 4 arquivos que ainda pedem `jsdom` dependem de
        // semântica de navegação/estilo que o happy-dom não reproduz.
        // Sem package.json: todo commit sobe a versão, e o gatilho padrão faria `vitest --changed`
        // rodar a suíte inteira (AGENTS.md, seção 6, "Execução local").
        forceRerunTriggers: ["**/{vitest,vite}.config.*/**"],
        // O next-auth (Auth.js v5) importa `next/server` sem extensão, o que o Node ESM não resolve
        // fora do Next: processado pelo Vite, o import resolve como no app.
        server: { deps: { inline: ["next-auth"] } },
        coverage: {
            provider: "v8",
            include: ["src/features/**/*.ts", "src/lib/**/*.ts"],
            exclude: ["src/**/*.d.ts", "src/**/types.ts", "src/**/index.ts", "src/**/*.config.ts"],
            reporter: ["text", "html", "lcov"],
        },
    },
    resolve: {
        alias: {
            "@": path.resolve(__dirname, "src"),
        },
    },
})
