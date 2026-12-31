/*!
 * Zaturno Marketing v1 (ZC-94/97): consentimento, origem publicitária, confirmação de formulários e referência do WhatsApp.
 * Nunca impede o envio original do site: toda falha fica contida aqui. Nada publicitário é lido nem guardado antes da
 * autorização, que o site informa a cada página. Uso: window.zaturnoMarketing = window.zaturnoMarketing || []; zaturnoMarketing.push(["consentimento", {...}]).
 */
;(function () {
    "use strict"
    var tag = document.currentScript || document.querySelector('script[data-site][src*="/marketing/v1.js"]')
    if (!tag) return
    var SITE = tag.getAttribute("data-site")
    var EMPRESA = tag.getAttribute("data-empresa")
    if (!SITE || !EMPRESA) return
    var API = new URL(tag.src, location.href).origin + "/api/entrada/v1/" + encodeURIComponent(EMPRESA) + "/marketing/sites/" + encodeURIComponent(SITE)
    var STORE_KEY = "zaturno:origem:" + SITE
    var PENDING_KEY = "zaturno:envio:" + SITE
    var PENDING_MS = 30 * 60 * 1000
    var RELOAD_MS = 30 * 60 * 1000
    var DAY_MS = 86400000
    var MAX_VISITS = 20
    var CLAIM_KEY = "zaturno:travessia:" + SITE
    var TRANSFER = "zt_origem"
    var TRANSFER_MS = 5 * 60 * 1000
    /* Página de sucesso: identificador do envio aceito, devolvido pelo site. */
    var ACCEPTED = "zt_envio"
    /* Referências do WhatsApp já emitidas para as visitas guardadas. */
    var REF_KEY = "zaturno:whatsapp:" + SITE
    var REF_RETRY_MS = 60 * 1000
    var UTMS = ["source", "medium", "campaign", "term", "content", "id"]
    var CLICKS = ["gclid", "gbraid", "wbraid", "fbclid"]

    function safe(run, fallback) {
        try {
            return run()
        } catch {
            return fallback
        }
    }

    var instances = (window.__zaturnoMarketing = window.__zaturnoMarketing || {})
    if (instances[SITE]) {
        safe(function () {
            instances[SITE].problema("instalacao_duplicada")
        })
        return
    }

    var config = null
    var clockOffset = 0
    var configPromise = null
    var consentSeq = 0
    /* A escolha atual do visitante, informada pelo site nesta página. A autorização guardada sozinha não basta. */
    var allowed = false
    /* Muda a cada revogação: resposta de travessia pedida antes dela não entra mais. */
    var claimSeq = 0
    var claiming = false
    var completing = {}
    var purgeTimer = null
    var lastAttempt = {}
    /* Pixel e evento que o site declarou para medir cada envio. */
    var pixelKeys = {}
    var sent = {}
    var reported = {}
    var waiting = []
    var refBusy = {}
    var refNone = {}
    var watching = null
    var foundButtons = {}
    var memory = {}

    /* Armazenamento: cai para a memória da página quando o navegador bloqueia. */
    function read(area, key) {
        var raw = safe(function () {
            return window[area].getItem(key)
        }, null)
        if (raw === null || raw === undefined) raw = memory[area + key] || null
        return raw ? safe(function () { return JSON.parse(raw) }, null) : null
    }
    function write(area, key, value) {
        var raw = value === null ? null : JSON.stringify(value)
        try {
            if (raw === null) window[area].removeItem(key)
            else window[area].setItem(key, raw)
            delete memory[area + key]
        } catch {
            memory[area + key] = raw
            problem("armazenamento_indisponivel")
        }
    }

    /* `crypto.randomUUID` só existe em contexto seguro. */
    function newId() {
        var id = safe(function () { return crypto.randomUUID() }, null)
        if (id) return id
        var bytes = safe(function () { return Array.prototype.slice.call(crypto.getRandomValues(new Uint8Array(16))) }, null)
        if (!bytes) {
            bytes = []
            for (var i = 0; i < 16; i++) bytes.push(Math.floor(Math.random() * 256))
        }
        return bytes.map(function (byte) { return (byte + 256).toString(16).slice(1) }).join("")
    }
    function now() {
        return Date.now() + clockOffset
    }

    /* Rede: texto simples evita o preflight e sobrevive à troca de página (`keepalive`). */
    function post(path, body) {
        return fetch(API + path, { method: "POST", mode: "cors", credentials: "omit", keepalive: true, headers: { "Content-Type": "text/plain" }, body: JSON.stringify(body) })
    }
    function requestConfig(renew) {
        var store = read("localStorage", STORE_KEY)
        var query = [store && store.m ? "manifestacao=" + encodeURIComponent(store.m) : "", renew ? "renovacao=1" : ""].filter(Boolean).join("&")
        return fetch(API + "/config" + (query ? "?" + query : ""), { mode: "cors", credentials: "omit" })
            .then(function (response) {
                if (!response.ok) throw new Error("config")
                return response.json()
            })
            .then(function (result) {
                config = result.data
                clockOffset = Date.parse(config.agora) - Date.now()
                var current = read("localStorage", STORE_KEY)
                if (current && (!config.coleta || (config.manifestacaoRevogada && store && current.m === store.m))) clearOrigin()
                if (!config.compartilhamento || (config.compartilhamentoRevogado && store && current && current.m === store.m)) dropShared()
                return config
            })
    }
    function loadConfig(force) {
        if (configPromise && !force) return configPromise
        configPromise = requestConfig(force)
        configPromise.catch(function () { configPromise = null })
        return configPromise
    }
    /* A sessão do script vence: renova uma vez e repete. */
    function postWithSession(path, build) {
        return loadConfig().then(function () {
            return post(path, build(config.sessao)).then(function (response) {
                if (response.status !== 401) return response
                return loadConfig(true).then(function () { return post(path, build(config.sessao)) })
            })
        })
    }
    function problem(category, formId) {
        var key = category + ":" + (formId || "")
        if (reported[key]) return
        reported[key] = true
        safe(function () {
            postWithSession("/diagnostico", function (sessao) {
                var body = { sessao: sessao, problemas: [category] }
                if (/^[a-z0-9][a-z0-9_-]{1,59}$/.test(formId || "")) body.formulario = formId
                return body
            }).catch(function () {})
        })
    }

    /* Consentimento e origem */
    function storedOrigin() {
        var store = read("localStorage", STORE_KEY)
        if (!store || !store.c) return null
        if (!(store.exp > now())) {
            clearOrigin()
            return null
        }
        return store
    }
    /* Origem que pode ser usada agora: coleta ligada na empresa e autorização confirmada nesta página. */
    function originStore() {
        return allowed && config && config.coleta ? storedOrigin() : null
    }
    function clearOrigin() {
        write("localStorage", STORE_KEY, null)
        if (read("localStorage", REF_KEY)) write("localStorage", REF_KEY, null)
        /* Envio já entregue que só esperava a origem não tem mais o que esperar. */
        var all = pendings()
        Object.keys(all).forEach(function (id) { if (all[id].e) savePending(id, null) })
        fillAll()
    }
    /* Os cookies da Meta servem só ao compartilhamento: vale a autorização de agora, não a de quando foram lidos. */
    function sharing(store) {
        return Boolean(store.share && config.compartilhamento)
    }
    function withoutShared(visit) {
        var copy = JSON.parse(JSON.stringify(visit))
        if (copy.cliques) {
            delete copy.cliques.fbc
            delete copy.cliques.fbp
        }
        return copy
    }
    function dropShared() {
        var store = read("localStorage", STORE_KEY)
        if (!store || !store.share) return
        store.share = false
        store.v.forEach(function (item) { item.d = withoutShared(item.d) })
        write("localStorage", STORE_KEY, store)
        fillAll()
    }
    function sendRevocations() {
        var key = STORE_KEY + ":revogar"
        var queue = read("localStorage", key) || []
        queue.forEach(function (comprovante) {
            post("/consentimento/revogar", { comprovante: comprovante })
                .then(function (response) {
                    if (response.status === 429 || response.status >= 500) return
                    var rest = (read("localStorage", key) || []).filter(function (item) { return item !== comprovante })
                    write("localStorage", key, rest.length ? rest : null)
                })
                .catch(function () {})
        })
    }
    function queueRevocations(list) {
        var key = STORE_KEY + ":revogar"
        write("localStorage", key, (read("localStorage", key) || []).concat(list))
        sendRevocations()
    }
    /* `keepCode`: mudar a escolha não descarta o código de travessia ainda não usado; retirar a autorização, sim. */
    function revoke(keepCode) {
        consentSeq++
        claimSeq++
        claiming = false
        allowed = false
        if (keepCode !== true) endClaim()
        var store = read("localStorage", STORE_KEY)
        clearOrigin()
        if (store && store.c) queueRevocations([store.c].concat(store.o || []))
    }
    /* Escolha atual confirmada: captura, busca a origem de outro endereço e completa envios que saíram sem ela. */
    function accept() {
        allowed = true
        captureVisit()
        claim()
        complete()
    }
    function consent(input) {
        input = input || {}
        if (!input.atribuicao) return revoke()
        if (!input.compartilhamento) dropShared()
        var seq = ++consentSeq
        loadConfig()
            .then(function () {
                if (seq !== consentSeq || !config.coleta) return
                var share = Boolean(input.compartilhamento) && Boolean(config.compartilhamento)
                var given = input.textos || {}
                var textos = { atribuicao: given.atribuicao || config.textos.atribuicao }
                if (share) textos.compartilhamento = given.compartilhamento || config.textos.compartilhamento
                var signature = JSON.stringify([share, textos])
                var store = storedOrigin()
                /* Mudou a escolha: a autorização anterior deixa de valer antes de pedir a nova. */
                if (store && store.k !== signature) {
                    revoke(true)
                    seq = consentSeq
                    store = null
                }
                if (store) return accept()
                return postWithSession("/consentimento", function (sessao) {
                    return { sessao: sessao, atribuicao: true, compartilhamento: share, textos: textos, referencia: String(input.referencia || "").slice(0, 200) }
                })
                    .then(function (response) { return response.ok ? response.json() : null })
                    .then(function (result) {
                        if (!result || !result.data.comprovante) return
                        /* Revogado enquanto a resposta chegava. */
                        if (seq !== consentSeq) {
                            post("/consentimento/revogar", { comprovante: result.data.comprovante }).catch(function () {})
                            return
                        }
                        var days = Math.min(config.armazenamentoDias, input.validadeDias > 0 ? input.validadeDias : config.armazenamentoDias)
                        var start = Date.parse(result.data.manifestadaEm)
                        /* Vale o que o CRM concedeu, não o que foi pedido. */
                        var granted = Boolean(result.data.finalidades && result.data.finalidades.compartilhamento)
                        write("localStorage", STORE_KEY, { c: result.data.comprovante, l: result.data.comprovante, m: result.data.manifestacaoId, em: start, exp: start + days * DAY_MS, k: signature, share: granted, v: [] })
                        accept()
                    })
            })
            .catch(function () {})
    }

    /* Travessia entre endereços do mesmo site: na URL vai só um código aleatório, que vale para uma autorização. */
    function takeIncoming() {
        var parts = location.search.slice(1).split("&")
        var found = parts.filter(function (part) { return part.indexOf(TRANSFER + "=") === 0 })[0]
        if (!found) return null
        var rest = parts.filter(function (part) { return part.indexOf(TRANSFER + "=") !== 0 }).join("&")
        history.replaceState(history.state, "", location.pathname + (rest ? "?" + rest : "") + location.hash)
        var code = found.slice(TRANSFER.length + 1)
        return /^[\w-]{32,64}$/.test(code) ? { codigo: code, ate: Date.now() + TRANSFER_MS } : null
    }
    function claimCode() {
        var code = incoming || read("sessionStorage", CLAIM_KEY)
        return code && code.ate > Date.now() ? code : null
    }
    function endClaim() {
        incoming = null
        claiming = false
        if (read("sessionStorage", CLAIM_KEY)) write("sessionStorage", CLAIM_KEY, null)
    }
    /* Só depois da autorização neste endereço. O código acompanha a aba até vencer, mesmo trocando de página. */
    function claim() {
        var code = claimCode()
        if (!code || claiming) return
        claiming = true
        write("sessionStorage", CLAIM_KEY, code)
        redeem(code.codigo, claimSeq, 400)
    }
    /* A página de saída pode ainda estar gravando: repete, cada vez mais espaçado, até o prazo do código. */
    function redeem(code, seq, delay) {
        postWithSession("/transferencia/resgatar", function (sessao) { return { sessao: sessao, codigo: code, comprovante: originStore().l } })
            .then(function (response) {
                if (response.ok) return response.json()
                return response.status === 429 || response.status >= 500 ? null : { data: { origem: null, encerrada: true } }
            })
            .catch(function () { return null })
            .then(function (result) {
                var pack = result && result.data.origem
                /* Revogado enquanto a resposta chegava: a origem recebida não entra e também é revogada. */
                if (seq !== claimSeq || (pack && !originStore())) return pack && queueRevocations([pack.comprovante])
                if (pack) {
                    adopt(pack)
                    applied(code)
                }
                if (pack || (result && result.data.encerrada) || !claimCode()) {
                    endClaim()
                    fillAll()
                    return complete()
                }
                setTimeout(function () { if (seq === claimSeq) redeem(code, seq, Math.min(delay * 2, 15000)) }, delay)
            })
            .catch(function () {})
    }
    /* Só depois de guardar: até aqui, a página seguinte da aba ainda pode pedir de novo. */
    function applied(code) {
        var proof = originStore().l
        postWithSession("/transferencia/resgatar", function (sessao) { return { sessao: sessao, codigo: code, comprovante: proof, aplicada: true } }).catch(function () {})
    }
    /* O CRM só entrega a origem quando a escolha daqui é a mesma de lá. */
    function adopt(pack) {
        var own = originStore()
        var received = {
            c: pack.comprovante, m: pack.manifestacaoId, em: Date.parse(pack.manifestadaEm), exp: Date.parse(pack.expiraEm),
            v: pack.visitas.map(function (visit) { return { s: "", t: Date.parse(visit.em), d: sharing(own) ? visit : withoutShared(visit) } }),
        }
        /* O comprovante mais antigo cobre as visitas dos dois; o outro é revogado junto, se for o caso. */
        var older = own.em <= received.em ? own : received
        var newer = older === own ? received : own
        var known = own.v.map(function (item) { return item.d.id })
        var visits = own.v.concat(received.v.filter(function (item) { return known.indexOf(item.d.id) < 0 }))
        visits.sort(function (a, b) { return a.t - b.t })
        if (visits.length > MAX_VISITS) visits.splice(1, visits.length - MAX_VISITS)
        var others = own.o || []
        if (newer.m !== older.m && others.indexOf(newer.c) < 0) others = others.concat(newer.c)
        /* `r` muda a cada travessia: a cobertura das mesmas visitas pode ter mudado, para todas as abas. */
        write("localStorage", STORE_KEY, { c: older.c, l: own.l, m: older.m, em: older.em, exp: older.exp, k: own.k, share: own.share, v: visits, o: others, r: newId() })
    }
    /* Devolve o endereço com o código, só para outro endereço autorizado deste site e com origem a levar. */
    function handoff(url) {
        return safe(function () {
            var store = originStore()
            var target = new URL(url, location.href)
            if (!store || !store.v.length || target.origin === location.origin || (config.destinos || []).indexOf(target.origin) < 0) return url
            var code = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(24)), function (byte) { return (byte + 256).toString(16).slice(1) }).join("")
            postWithSession("/transferencia", function (sessao) {
                var pack = attribution()
                if (!pack) throw new Error("origem")
                return { sessao: sessao, codigo: code, destino: target.origin, expiraEm: new Date(store.exp).toISOString(), atribuicao: pack }
            }).catch(function () {})
            var parts = target.href.split("#")
            return parts[0] + (parts[0].indexOf("?") < 0 ? "?" : "&") + TRANSFER + "=" + code + (parts.length > 1 ? "#" + parts.slice(1).join("#") : "")
        }, url)
    }

    /* WhatsApp: a referência é preparada antes do clique, para a navegação nunca esperar. Sem ela, o link segue como está. */
    function buttons() {
        return config && config.ativo && config.coleta ? config.whatsapp || [] : []
    }
    function buttonSelector(button) {
        return '[data-zaturno-whatsapp="' + button.id + '"]'
    }
    function onPage(button) {
        if (document.querySelector(buttonSelector(button))) return true
        return Boolean(button.seletor) && Boolean(safe(function () { return document.querySelector(button.seletor) }, null))
    }
    function buttonOf(link) {
        return buttons().filter(function (button) {
            if (link.closest(buttonSelector(button))) return true
            return Boolean(button.seletor) && Boolean(safe(function () { return link.closest(button.seletor) }, null))
        })[0] || null
    }
    /* Muda com o botão, o número, a autorização, a travessia e as visitas. */
    function refSlot(button) {
        var store = originStore()
        if (!store || !store.v.length) return null
        return [button.id, button.telefone, store.m, store.r || "", store.v.map(function (item) { return item.d.id }).join(",")].join("|")
    }
    function savedRefs() {
        var all = read("localStorage", REF_KEY) || {}
        var valid = {}
        Object.keys(all).forEach(function (slot) { if (!all[slot].e || all[slot].e > now()) valid[slot] = all[slot] })
        return valid
    }
    function saveRef(button, slot, value) {
        var all = savedRefs()
        /* Só a referência atual de cada botão interessa. */
        Object.keys(all).forEach(function (key) { if (key.indexOf(button.id + "|") === 0) delete all[key] })
        if (value) all[slot] = value
        write("localStorage", REF_KEY, Object.keys(all).length ? all : null)
    }
    function requestRef(button) {
        var slot = refSlot(button)
        if (!slot || refNone[slot] || refBusy[slot] > Date.now()) return
        var saved = savedRefs()[slot]
        if (saved && saved.r) return
        /* O pedido guarda o próprio identificador: repetir depois de uma falha devolve a mesma referência. */
        var id = (saved && saved.s) || newId()
        if (!saved) saveRef(button, slot, { s: id })
        refBusy[slot] = Date.now() + REF_RETRY_MS
        postWithSession("/whatsapp/referencias", function (sessao) {
            var pack = attribution()
            if (!pack || refSlot(button) !== slot) throw new Error("origem")
            return { sessao: sessao, botao: button.id, solicitacao: id, atribuicao: pack, outrosComprovantes: originStore().o || [] }
        })
            .then(function (response) {
                if (response.status === 429 || response.status >= 500) return null
                /* Pedido que o CRM não reconhece mais: o próximo começa do zero. */
                return response.ok ? response.json() : { data: { referencia: null } }
            })
            .then(function (result) {
                /* Revogado, com visita nova ou com travessia concluída, nesta aba ou em outra, enquanto a resposta chegava. */
                if (!result || refSlot(button) !== slot) return
                if (!result.data.referencia) {
                    refNone[slot] = true
                    return saveRef(button, slot, null)
                }
                saveRef(button, slot, { s: id, r: result.data.referencia, e: Date.parse(result.data.expiraEm) })
            })
            .catch(function () {})
    }
    function reportButtons(list) {
        var fresh = list.filter(function (button) { return !button.detectado && !foundButtons[button.id] }).map(function (button) { return button.id })
        if (!fresh.length) return
        fresh.forEach(function (id) { foundButtons[id] = true })
        postWithSession("/diagnostico", function (sessao) { return { sessao: sessao, botoes: fresh } }).catch(function () {})
    }
    function prepareWhatsApp() {
        safe(function () {
            var present = buttons().filter(onPage)
            reportButtons(present)
            present.forEach(requestRef)
        })
    }
    /* Botões acrescentados depois do carregamento da página. */
    function watchPage() {
        if (!buttons().length || typeof MutationObserver !== "function") return
        new MutationObserver(function () {
            if (watching) return
            watching = setTimeout(function () { watching = null; prepareWhatsApp() }, 300)
        }).observe(document.documentElement, { childList: true, subtree: true })
    }
    function whatsappPhone(target) {
        var host = target.hostname.toLowerCase()
        var digits = ""
        if (host === "wa.me" || host === "www.wa.me") digits = target.pathname.replace(/\D/g, "")
        else if (target.protocol === "whatsapp:" || host === "api.whatsapp.com" || host === "web.whatsapp.com") digits = (target.searchParams.get("phone") || "").replace(/\D/g, "")
        else return null
        return digits || null
    }
    /* No Brasil, o mesmo celular aparece com e sem o nono dígito. */
    function samePhone(a, b) {
        function base(value) { return /^55\d{2}9\d{8}$/.test(value) ? value.slice(0, 4) + value.slice(5) : value }
        return base(a) === base(b)
    }
    /* Acrescenta a referência ao texto que o site já tinha; sem texto, usa a mensagem do cadastro. */
    function withReference(button, url) {
        return safe(function () {
            var target = new URL(url, location.href)
            var phone = whatsappPhone(target)
            if (!phone) return url
            if (!samePhone(phone, button.telefone)) {
                problem("whatsapp_outro_numero")
                return url
            }
            requestRef(button)
            var saved = savedRefs()[refSlot(button)]
            if (!saved || !saved.r) return url
            var text = target.searchParams.get("text") || button.mensagem || ""
            if (/^[ \t]*Ref: ZT-[0-9A-Z]{10}[ \t\r]*$/m.test(text)) return url
            var message = (text.trim() ? text + "\n\n" : "") + "Ref: ZT-" + saved.r
            var parts = url.split("#")
            var at = parts[0].indexOf("?")
            var kept = at < 0 ? [] : parts[0].slice(at + 1).split("&").filter(function (part) { return part && part.split("=")[0] !== "text" })
            return (at < 0 ? parts[0] : parts[0].slice(0, at)) + "?" + kept.concat("text=" + encodeURIComponent(message)).join("&") + (parts.length > 1 ? "#" + parts.slice(1).join("#") : "")
        }, url)
    }
    function whatsappUrl(id, url) {
        var button = buttons().filter(function (item) { return item.id === id })[0]
        return button ? withReference(button, url) : url
    }
    function onLinkClick(event) {
        safe(function () {
            if (event.type === "auxclick" && event.button !== 1) return
            var link = event.target.closest ? event.target.closest("a[href]") : null
            if (!link || typeof link.href !== "string") return
            var button = buttonOf(link)
            var next = button ? withReference(button, link.href) : handoff(link.href)
            if (next === link.href) return
            var original = link.getAttribute("href")
            link.setAttribute("href", next)
            /* O navegador já leu o endereço: o link da página volta ao que era. */
            setTimeout(function () { if (link.getAttribute("href") === next) link.setAttribute("href", original) }, 0)
        })
    }
    function cookie(name) {
        var match = safe(function () { return document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)")) }, null)
        return match ? safe(function () { return decodeURIComponent(match[1]) }, null) : null
    }
    function captureVisit() {
        var store = originStore()
        if (!store) return
        var params = new URLSearchParams(location.search)
        function value(name, max) {
            var text = params.get(name)
            return text && text.length <= max ? text : null
        }
        var visit = { utm: {}, cliques: {} }
        var found = false
        UTMS.forEach(function (name) {
            var text = value("utm_" + name, 200)
            if (text) { visit.utm[name] = text; found = true }
        })
        CLICKS.forEach(function (name) {
            var text = value(name, 500)
            if (text) { visit.cliques[name] = text; found = true }
        })
        ;["conjunto", "anuncio"].forEach(function (name) {
            var id = value("zt_" + name + "_id", 200)
            var nome = value("zt_" + name, 200)
            if (id || nome) { visit[name] = { id: id, nome: nome }; found = true }
        })
        /* Sem parâmetro novo, a origem anterior continua valendo. */
        if (!found) return fillAll()
        var signature = JSON.stringify(visit)
        var last = store.v[store.v.length - 1]
        if (last && last.s === signature && now() - last.t < RELOAD_MS) return fillAll()
        if (sharing(store)) {
            ;["fbc", "fbp"].forEach(function (name) {
                var text = cookie("_" + name)
                if (text && text.length <= 500) visit.cliques[name] = text
            })
        }
        var at = Math.max(now(), store.em)
        visit.id = newId()
        visit.em = new Date(at).toISOString()
        visit.pagina = location.pathname.slice(0, 200)
        store.v.push({ s: signature, t: at, d: visit })
        /* Guarda sempre a primeira e as mais recentes. */
        if (store.v.length > MAX_VISITS) store.v.splice(1, store.v.length - MAX_VISITS)
        write("localStorage", STORE_KEY, store)
        fillAll()
    }
    function pageAddress() {
        return (location.origin + location.pathname).slice(0, 400)
    }
    /* Sinais da conversão: só com o compartilhamento em vigor e a escolha feita antes do envio. */
    function signals(store, id, attempt) {
        if (!sharing(store) || store.em > attempt.w) return null
        /* Sem a confirmação nesta página (modalidade API), o horário é o do recebimento no CRM. */
        var data = { em: attempt.c ? new Date(attempt.c).toISOString() : null, pagina: attempt.p, navegador: String(navigator.userAgent || "").slice(0, 512) || null, pixel: pixelKeys[id] || attempt.x || null }
        ;["fbc", "fbp"].forEach(function (name) {
            var text = cookie("_" + name)
            if (text && text.length <= 500) data[name] = text
        })
        return data
    }
    /* `attempt`: envio a que o pacote se refere; sem ele, só a origem. */
    function attribution(id, attempt) {
        var store = originStore()
        if (!store) return null
        var pack = { comprovante: store.c, visitas: store.v.map(function (item) { return sharing(store) ? item.d : withoutShared(item.d) }) }
        var data = attempt ? signals(store, id, attempt) : null
        if (data) pack.sinais = data
        return pack
    }

    /* Formulários */
    function forms() {
        return config && config.ativo ? config.formularios : []
    }
    function formById(id) {
        return forms().filter(function (item) { return item.id === id })[0] || null
    }
    function matches(element, form) {
        if (element.getAttribute("data-zaturno-form") === form.id) return true
        return Boolean(form.seletor) && safe(function () { return element.matches(form.seletor) }, false)
    }
    function elementsOf(form) {
        var selector = '[data-zaturno-form="' + form.id + '"]'
        var list = Array.prototype.slice.call(document.querySelectorAll(selector))
        if (form.seletor) {
            safe(function () {
                Array.prototype.forEach.call(document.querySelectorAll(form.seletor), function (item) {
                    if (list.indexOf(item) < 0) list.push(item)
                })
            })
        }
        return list
    }
    function named(element, name) {
        return Array.prototype.filter.call(element.querySelectorAll("input, select, textarea"), function (field) { return field.name === name || field.id === name })
    }
    /* Só os campos mapeados; senha nunca é lida, mesmo mapeada. */
    function readFields(element, form) {
        var values = {}
        Object.keys(form.mapeamento).forEach(function (field) {
            var name = form.mapeamento[field]
            if (!name) return
            var found = named(element, name).filter(function (item) { return item.type !== "password" && item.type !== "file" })
            if (!found.length) return problem("campo_nao_encontrado", form.id)
            var chosen = found.filter(function (item) { return (item.type !== "radio" && item.type !== "checkbox") || item.checked })[0]
            var text = chosen ? String(chosen.value || "").trim() : ""
            if (text) values[field] = text.slice(0, 300)
        })
        return values
    }
    function setHidden(element, name, value, create) {
        var field = named(element, name)[0]
        if (!field && create) {
            field = document.createElement("input")
            field.type = "hidden"
            field.name = name
            element.appendChild(field)
        }
        if (field) field.value = value
    }
    function fill(element, form, id) {
        var create = form.confirmacao === "api"
        var current = named(element, "zaturno_submissao")[0]
        var chosen = id || (current && current.value) || newId()
        if (id || create || current) setHidden(element, "zaturno_submissao", chosen, create)
        var pack = attribution(chosen, { w: attemptTime(), p: pageAddress() })
        setHidden(element, "zaturno_atribuicao", pack ? JSON.stringify(pack) : "", create)
    }
    function fillAll() {
        prepareWhatsApp()
        safe(function () {
            forms().forEach(function (form) {
                elementsOf(form).forEach(function (element) {
                    if (element.tagName === "FORM") fill(element, form, null)
                })
            })
        })
    }
    function pendings() {
        var all = read("sessionStorage", PENDING_KEY) || {}
        var expired = Object.keys(all).filter(function (id) { return Date.now() - all[id].t >= PENDING_MS })
        if (expired.length) {
            expired.forEach(function (id) { delete all[id] })
            write("sessionStorage", PENDING_KEY, Object.keys(all).length ? all : null)
        }
        return all
    }
    /* Os dados do formulário saem da aba no prazo, mesmo que nada mais aconteça nela. */
    function schedulePurge() {
        clearTimeout(purgeTimer)
        var all = pendings()
        var ends = Object.keys(all).map(function (id) { return all[id].t + PENDING_MS })
        if (ends.length) purgeTimer = setTimeout(schedulePurge, Math.max(0, Math.min.apply(null, ends) - Date.now()))
    }
    function savePending(id, value) {
        var all = pendings()
        if (value) all[id] = value
        else delete all[id]
        write("sessionStorage", PENDING_KEY, Object.keys(all).length ? all : null)
        schedulePurge()
    }
    /* Tentativas do formulário ainda sem confirmação, da mais nova para a mais antiga. */
    function openAttempts(formId) {
        var all = pendings()
        return Object.keys(all)
            .filter(function (id) { return all[id].f === formId && !all[id].ok })
            .sort(function (a, b) { return all[b].n - all[a].n })
    }
    /* Hora do envio no relógio do CRM: a origem anexada depois só leva visitas anteriores a ela. */
    function attemptTime() {
        var store = originStore()
        return Math.max(now(), store ? store.em : 0)
    }
    /* Cada tentativa tem o próprio identificador; repetir os mesmos dados sem confirmação reaproveita o mesmo. */
    function prepare(form, element) {
        var id = newId()
        if (form.confirmacao !== "api") {
            var campos = readFields(element, form)
            var all = pendings()
            var content = JSON.stringify(campos)
            var open = openAttempts(form.id)
            id = open.filter(function (item) { return JSON.stringify(all[item].campos) === content })[0] || id
            var newest = open.length ? all[open[0]].n : 0
            savePending(id, { f: form.id, campos: campos, t: Date.now(), n: newest + 1, w: attemptTime(), p: pageAddress() })
        }
        lastAttempt[form.id] = id
        fill(element, form, id)
        return id
    }
    function deliver(id, pending, origin) {
        return postWithSession("/formularios/" + encodeURIComponent(pending.f) + "/captura", function (sessao) {
            var body = { sessao: sessao, submissaoId: id, atribuicao: origin() }
            if (pending.e) body.complemento = pending.e
            else body.campos = pending.campos
            return body
        })
    }
    /* O contato segue na hora. Sem a escolha desta página ele vai sem origem, que entra depois, se for autorizada. */
    function send(id, pending) {
        var origin = null
        sent[id] = true
        deliver(id, pending, function () {
            origin = attribution(id, pending)
            if (origin && !origin.visitas.length && claimCode()) origin = null
            return origin
        })
            .then(function (response) {
                /* Limite ou falha do CRM: fica guardado e a próxima página tenta de novo. */
                if (response.status === 429 || response.status >= 500) return
                if (origin || !config.coleta || !(storedOrigin() || claimCode())) return savePending(id, null)
                return response.json().catch(function () { return null }).then(function (result) {
                    var receipt = result && result.data && result.data.complemento
                    /* Fica só o recibo: os dados da pessoa já chegaram ao CRM. */
                    savePending(id, receipt && (storedOrigin() || claimCode()) ? { f: pending.f, t: pending.t, n: pending.n, w: pending.w, c: pending.c, p: pending.p, x: pixelKeys[id] || pending.x || null, ok: true, e: receipt } : null)
                    complete()
                })
            })
            .catch(function () {})
    }
    /* Acrescenta a origem autorizada ao envio já entregue, só com o recibo dele. */
    function complete() {
        if (!originStore()) return
        var all = pendings()
        Object.keys(all).forEach(function (id) {
            var pending = all[id]
            if (!pending.e || completing[id]) return
            function origin() {
                var pack = attribution(id, pending)
                if (!pack) throw new Error("origem")
                pack.visitas = pack.visitas.filter(function (visit) { return Date.parse(visit.em) <= pending.w })
                return pack
            }
            var ready = origin()
            if (!ready.visitas.length && !ready.sinais) return claimCode() ? undefined : savePending(id, null)
            completing[id] = true
            deliver(id, pending, origin)
                .then(function (response) {
                    delete completing[id]
                    if (response.status !== 429 && response.status < 500) savePending(id, null)
                })
                .catch(function () { delete completing[id] })
        })
    }
    /* Só depois do sucesso do formulário, e só a tentativa que o site aceitou. */
    function confirm(formId, data) {
        /* A hora do aceite é a desta chamada, não a do clique de envio nem a de uma retentativa. */
        var at = Date.now()
        loadConfig()
            .then(function () {
                if (!config.ativo) return
                var form = formById(formId)
                if (!form) return problem("formulario_nao_encontrado", formId)
                if (form.confirmacao === "api") return
                var all = pendings()
                var open = openAttempts(formId)
                var id = (data && data.submissaoId) || null
                if (id && (sent[id] || (all[id] && all[id].ok))) return
                if (data && data.campos) {
                    id = id || (open.length === 1 ? open[0] : newId())
                    all[id] = { f: formId, campos: data.campos, t: Date.now(), n: 0, w: attemptTime(), p: pageAddress() }
                } else if (!id) {
                    if (!open.length) {
                        if (Object.keys(all).some(function (item) { return all[item].f === formId && all[item].ok })) return
                        return problem("confirmacao_sem_dados", formId)
                    }
                    /* Com mais de uma em aberto não dá para saber qual foi aceita: nenhuma é enviada no lugar da outra. */
                    if (open.length > 1) return problem("confirmacao_ambigua", formId)
                    id = open[0]
                }
                var pending = all[id]
                if (!pending || pending.f !== formId) return problem("confirmacao_sem_dados", formId)
                pending.ok = true
                pending.c = pending.c || Math.max(at + clockOffset, pending.w)
                pending.x = pixelKeys[id] || pending.x || null
                savePending(id, pending)
                send(id, pending)
            })
            .catch(function () {})
    }
    /* Pixel e evento no formato da Meta; qualquer outra coisa não declara nada. */
    function pixelPair(input) {
        var id = String((input && input.id) || "")
        var evento = String((input && input.evento) || "")
        return /^\d{5,25}$/.test(id) && /^[A-Za-z][A-Za-z0-9_]{1,49}$/.test(evento) ? { id: id, evento: evento } : null
    }
    /*
     * A autorização pode ter sido retirada em outro endereço do site ou no CRM com esta página aberta: pergunta ao CRM
     * antes de cada disparo. Sem resposta, não libera. Consulta própria, para uma falha dela não atingir a confirmação.
     */
    function releasePixel(id) {
        var store = originStore()
        var pending = pendings()[id]
        var pair = pixelKeys[id] || (pending && pending.x) || null
        if (!pair || !store || !sharing(store)) return Promise.resolve(null)
        return requestConfig(true)
            .then(function (result) {
                var current = originStore()
                return !result.manifestacaoRevogada && !result.compartilhamentoRevogado && current && current.m === store.m && sharing(current) ? pair : null
            })
            .catch(function () { return null })
    }
    function trimPath(path) {
        return path.length > 1 ? path.replace(/\/+$/, "") : path
    }
    function checkSuccessPage() {
        forms().forEach(function (form) {
            if (form.confirmacao !== "pagina_sucesso" || trimPath(form.confirmacaoValor) !== trimPath(location.pathname)) return
            var open = openAttempts(form.id)
            var accepted = new URLSearchParams(location.search).get(ACCEPTED)
            /* Abrir a página de agradecimento sem um envio antes não confirma nada. */
            if (accepted ? open.indexOf(accepted) >= 0 : open.length) confirm(form.id, accepted ? { submissaoId: accepted } : null)
        })
    }
    function onSubmit(event) {
        safe(function () {
            var element = event.target
            if (!element || element.tagName !== "FORM") return
            forms().forEach(function (form) {
                if (matches(element, form)) prepare(form, element)
            })
        })
    }

    /* Google Tag Manager: observa o dataLayer sem mudar o que ele devolve. */
    function readLayerEvent(entry) {
        safe(function () {
            if (!entry || typeof entry.event !== "string") return
            forms().forEach(function (form) {
                if (form.confirmacao === "gtm" && form.confirmacaoValor === entry.event) confirm(form.id, entry.zaturno)
            })
        })
    }
    function watchDataLayer() {
        var layer = (window.dataLayer = window.dataLayer || [])
        var original = layer.push
        layer.push = function () {
            var result = original.apply(this, arguments)
            Array.prototype.forEach.call(arguments, readLayerEvent)
            return result
        }
    }
    function onNavigate() {
        safe(function () {
            captureVisit()
            checkSuccessPage()
        })
    }
    /* Aplicações de página única. */
    function watchHistory() {
        ;["pushState", "replaceState"].forEach(function (name) {
            var original = history[name]
            history[name] = function () {
                var result = original.apply(this, arguments)
                setTimeout(onNavigate, 0)
                return result
            }
        })
        window.addEventListener("popstate", function () { setTimeout(onNavigate, 0) })
    }

    var api = {
        consentimento: consent,
        revogar: function () { revoke() },
        confirmar: function (formId, data) { confirm(formId, data) },
        /*
         * Identificador do último envio preparado: leia no evento `submit` e devolva na confirmação. Para usá-lo como
         * `eventID` do Pixel, declare `{ pixel: { id, evento } }`: é o que confirma ao CRM a chave, o Pixel e o evento.
         */
        envio: function (formId, options) {
            var id = lastAttempt[formId] || null
            var pair = options ? pixelPair(options.pixel) : null
            if (id && pair) {
                pixelKeys[id] = pair
                var pending = pendings()[id]
                if (pending) {
                    pending.x = pair
                    savePending(id, pending)
                }
                var form = formById(formId)
                if (form) elementsOf(form).forEach(function (element) {
                    var field = named(element, "zaturno_submissao")[0]
                    if (field && field.value === id) fill(element, form, id)
                })
            }
            return id
        },
        /*
         * Chame depois do sucesso do formulário: `callback` recebe o Pixel e o evento declarados só se o CRM confirmar que o
         * compartilhamento continua autorizado. `null` (sem escolha, recusado, revogado ou sem resposta) = não dispare o
         * Pixel. Não afeta a confirmação.
         */
        pixelLiberado: function (id, callback) {
            if (typeof callback !== "function") return
            releasePixel(id).then(function (pair) { safe(function () { callback(pair) }) })
        },
        /* Para redirecionamento por código a outro endereço do mesmo site. */
        transferir: handoff,
        /* Para botão de WhatsApp aberto por código: devolve o endereço com a referência, ou o mesmo. */
        whatsapp: whatsappUrl,
        /* Para formulário enviado por código, sem o evento `submit`: devolve o identificador do envio. */
        preparar: function (formId, element) {
            var form = formById(formId)
            return form && element ? prepare(form, element) : null
        },
        atribuicao: function () { return attribution() },
        pronto: function (callback) {
            if (config) callback()
            else waiting.push(callback)
        },
    }
    instances[SITE] = { problema: problem }
    function run(command) {
        safe(function () {
            var name = command && command[0]
            if (Object.prototype.hasOwnProperty.call(api, name)) api[name].apply(null, Array.prototype.slice.call(command, 1))
        })
    }

    var incoming = safe(takeIncoming, null)
    safe(function () {
        document.addEventListener("submit", onSubmit, true)
        document.addEventListener("click", onLinkClick, true)
        document.addEventListener("auxclick", onLinkClick, true)
    })
    safe(watchHistory)
    safe(watchDataLayer)
    var queued = window.zaturnoMarketing
    window.zaturnoMarketing = api
    api.push = function () {
        Array.prototype.forEach.call(arguments, run)
    }
    if (Array.isArray(queued)) queued.forEach(run)
    safe(sendRevocations)
    safe(schedulePurge)
    safe(function () {
        loadConfig()
            .then(function () {
                /* Descarta a origem vencida mesmo sem nova escolha. */
                storedOrigin()
                onNavigate()
                fillAll()
                watchPage()
                var all = pendings()
                Object.keys(all).forEach(function (id) { if (all[id].ok && !all[id].e) send(id, all[id]) })
                waiting.splice(0).forEach(function (callback) { safe(callback) })
            })
            .catch(function () {})
    })
})()
