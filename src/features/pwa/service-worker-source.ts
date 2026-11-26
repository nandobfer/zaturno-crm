import { PWA_VERSION_PATTERN } from "@/lib/platform-theme/pwa"

/**
 * Service worker do app instalável (ZC-49), mínimo de propósito: o CRM é multiempresa e em tempo real, então nada de
 * página, API, sessão ou dado sai de cache. Ele só guarda a página offline e a mostra quando uma NAVEGAÇÃO falha sem
 * rede. Toda outra requisição (`/api/*`, Auth.js, `/_next/*`, envios, downloads, Pusher) passa direto pelo navegador.
 *
 * Atualização: a versão (build + carimbo do tema) vai no código; cada deploy ou troca no Tema muda o arquivo, e o
 * novo assume na hora (`skipWaiting` + `clients.claim`), apagando o cache da versão anterior.
 */

export const OFFLINE_PATH = "/offline.html"
export const PWA_CACHE_PREFIX = "zaturno-offline-"

/** Versão válida para o código e o nome do cache; qualquer outra coisa vira `fallback`. */
export function safePwaVersion(value: string | null | undefined, fallback: string): string {
    return value && PWA_VERSION_PATTERN.test(value) ? value : fallback
}

export function serviceWorkerSource(version: string): string {
    if (!PWA_VERSION_PATTERN.test(version)) throw new Error("Versão do service worker inválida")
    const cacheName = JSON.stringify(`${PWA_CACHE_PREFIX}${version}`)
    const offline = JSON.stringify(`${OFFLINE_PATH}?v=${version}`)
    const prefix = JSON.stringify(PWA_CACHE_PREFIX)
    return `/* Zaturno — service worker ${version} */
"use strict";
var CACHE = ${cacheName};
var OFFLINE = ${offline};
var PREFIX = ${prefix};

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE)
      .then(function (cache) { return cache.add(new Request(OFFLINE, { cache: "reload" })); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.filter(function (key) { return key.indexOf(PREFIX) === 0 && key !== CACHE; }).map(function (key) { return caches.delete(key); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.mode !== "navigate" || request.method !== "GET") return;
  event.respondWith(
    fetch(request).catch(function () {
      return caches.open(CACHE)
        .then(function (cache) { return cache.match(OFFLINE); })
        .then(function (response) { return response || Response.error(); });
    })
  );
});
`
}
