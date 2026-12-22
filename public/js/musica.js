// ==========================================
// MÚSICA DE LA PARTIDA
// ==========================================
// - Partida: assets/sonidos/action_02.ogg — "Horror Soundtrack - The Hangar" de
//   Kenten Fina, licencia CC-BY 3.0 (créditos en assets/sonidos/CREDITS.md).
//   Música misteriosa y de peligro. En los últimos 30 segundos sube el volumen,
//   va más rápida y se oye un corazón que late cada vez más deprisa (Latido,
//   en compositor.js). Al terminar se apaga con un fundido.
// - Menús (inicio, sala de espera) y podio: assets/sonidos/amb_02.ogg, del mismo
//   álbum que la partida (misterio tranquilo). Así todo el juego suena coherente.
//   Al empezar la partida se apaga con un fundido y al terminar vuelve.
//
// Controles: botón de sonido de la barra superior (btnSonido) y, durante la
// partida, botón y barra de volumen del HUD (btnMusica, volumenMusica).
// La elección se guarda en el navegador (localStorage).
// La usa juego.js: Musica.iniciar(), Musica.actualizar(ms), Musica.terminar(), Musica.detener().

const Musica = (function() {
    const ULTIMOS_MS = 30000;
    const VOLUMEN_NORMAL = 0.75;   // parte del volumen elegido durante la exploración
    const VELOCIDAD_FINAL = 1.1;   // un 10 % más rápida en los últimos 30 s

    const pista = new Audio("assets/sonidos/action_02.ogg");
    pista.loop = true;
    pista.preload = "auto";

    // Música de los menús
    const VOLUMEN_MENU = 0.8;
    const menu = new Audio("assets/sonidos/amb_02.ogg");
    menu.loop = true;
    menu.preload = "auto";
    let fundidoMenu = 0;
    let temporizadorMenu = null;
    let menuQuiereSonar = false;

    let volumen = Number(localStorage.getItem("lumi-volumen-musica"));
    if (!(volumen >= 0 && volumen <= 1) || localStorage.getItem("lumi-volumen-musica") === null) volumen = 0.6;
    let activa = localStorage.getItem("lumi-musica-activa") !== "no";

    // Silencios que no dependen del jugador: anuncio de CrazyGames o su ajuste "muteAudio"
    const silencios = new Set();
    function silenciado() { return silencios.size > 0; }

    let sonando = false;
    let finalActivo = false;
    let fundido = 1;          // 0 -> 1 al empezar, 1 -> 0 al terminar
    let temporizador = null;

    // Volumen real = elegido x parte de la partida x fundido
    function aplicarVolumen() {
        const parte = finalActivo ? 1 : VOLUMEN_NORMAL;
        const suena = activa && !silenciado();
        pista.volume = suena ? Math.min(1, volumen * parte * fundido) : 0;
        if (typeof Latido !== "undefined") Latido.volumen(suena ? Math.min(1.6, volumen * 1.6 * fundido) : 0);
    }

    // Fundido de "desde" a "hasta" en "ms"; al acabar llama a "alTerminar"
    function fundir(desde, hasta, ms, alTerminar) {
        clearInterval(temporizador);
        const inicio = performance.now();
        fundido = desde;
        aplicarVolumen();
        temporizador = setInterval(function() {
            const t = Math.min(1, (performance.now() - inicio) / ms);
            fundido = desde + (hasta - desde) * t;
            aplicarVolumen();
            if (t >= 1) {
                clearInterval(temporizador);
                if (alTerminar) alTerminar();
            }
        }, 50);
    }

    // ----- Música de los menús -----
    function aplicarVolumenMenu() {
        menu.volume = activa && !silenciado() ? Math.min(1, volumen * VOLUMEN_MENU * fundidoMenu) : 0;
    }
    function fundirMenu(hasta, ms, alTerminar) {
        clearInterval(temporizadorMenu);
        const desde = fundidoMenu, inicio = performance.now();
        temporizadorMenu = setInterval(function() {
            const t = Math.min(1, (performance.now() - inicio) / ms);
            fundidoMenu = desde + (hasta - desde) * t;
            aplicarVolumenMenu();
            if (t >= 1) {
                clearInterval(temporizadorMenu);
                if (alTerminar) alTerminar();
            }
        }, 50);
    }
    // Pone la música de los menús (si no hay partida y el sonido está activado).
    // Devuelve true si acaba de arrancar desde parada.
    function arrancarMenu() {
        if (sonando || !activa) return false;
        menuQuiereSonar = true;
        if (!menu.paused) { fundirMenu(1, 1500); return false; }
        const intento = menu.play();   // el navegador puede bloquearla hasta el primer clic
        if (intento && intento.catch) intento.catch(function() {});
        fundirMenu(1, 1500);
        return true;
    }
    function pararMenu(ms) {
        menuQuiereSonar = false;
        fundirMenu(0, ms, function() { if (!menuQuiereSonar) menu.pause(); });
    }

    function iniciar() {
        pararMenu(800);
        sonando = true;
        finalActivo = false;
        pista.playbackRate = 1;
        pista.currentTime = 0;
        // El navegador solo deja sonar audio después de un clic en la página
        // (en LUMI siempre lo hay: "Jugar", "Crear sala", "Unirme"...)
        const intento = pista.play();
        if (intento && intento.catch) intento.catch(function() {});
        fundir(0, 1, 1500);
    }

    // Tiempo que queda de partida (llega del servidor unas 20 veces por segundo)
    function actualizar(restanteMs) {
        if (!sonando) return;
        const final = restanteMs <= ULTIMOS_MS && restanteMs > 0;
        // El corazón late más rápido cuanto menos tiempo queda
        if (final) Latido.ritmo(1 - restanteMs / ULTIMOS_MS);
        if (final === finalActivo) return;
        finalActivo = final;
        pista.playbackRate = final ? VELOCIDAD_FINAL : 1;
        if (final && activa) Latido.empezar(); else Latido.parar();
        aplicarVolumen();
    }

    function parar(ms) {
        if (!sonando) return;
        sonando = false;
        Latido.parar();
        fundir(fundido, 0, ms, function() {
            pista.pause();
            pista.playbackRate = 1;
            finalActivo = false;
            arrancarMenu();             // vuelve la música de los menús
        });
    }

    // ----- Controles -----
    const btnSonido = document.getElementById("btnSonido");
    const btnMusica = document.getElementById("btnMusica");
    const barraVolumen = document.getElementById("volumenMusica");

    function mostrarControles() {
        btnSonido.setAttribute("aria-pressed", activa ? "true" : "false");
        btnMusica.setAttribute("aria-pressed", activa ? "true" : "false");
        btnMusica.textContent = activa ? "🔊" : "🔇";
        btnMusica.setAttribute("aria-label", t(activa ? "Quitar la música" : "Poner la música"));
        barraVolumen.value = Math.round(volumen * 100);
    }

    function cambiarActiva() {
        activa = !activa;
        // Activar con el volumen a 0 no se oiría nada: se vuelve al volumen normal
        if (activa && volumen === 0) volumen = 0.6;
        localStorage.setItem("lumi-musica-activa", activa ? "si" : "no");
        localStorage.setItem("lumi-volumen-musica", String(volumen));
        if (!activa && !sonando) {           // quitar el sonido corta también la muestra
                clearInterval(temporizador);
            pista.pause();
        }
        if (!activa && typeof Sonidos !== "undefined") Sonidos.callarTodo();
        if (!activa) { clearInterval(temporizadorMenu); menu.pause(); Latido.parar(); }
        if (activa && finalActivo && sonando) Latido.empezar();
        aplicarVolumen();
        aplicarVolumenMenu();
        mostrarControles();
        relanzarSiBloqueada();
        arrancarMenu();
    }

    // Algunos navegadores (Edge, sobre todo) bloquean la música si empieza sola.
    // Si la partida está en marcha y la música está parada, un clic o una tecla
    // del jugador la vuelve a lanzar.
    let ultimoRelanzo = 0;
    function relanzarSiBloqueada() {
        // Fuera de la partida: el primer clic o tecla pone la música de los menús
        if (!sonando) {
            if (activa && menu.paused && arrancarMenu()) ultimoRelanzo = performance.now();
            return;
        }
        if (!activa || !pista.paused) return;
        ultimoRelanzo = performance.now();
        const intento = pista.play();
        if (intento && intento.catch) intento.catch(function() {});
        aplicarVolumen();
    }
    document.addEventListener("pointerdown", relanzarSiBloqueada);
    document.addEventListener("keydown", relanzarSiBloqueada);

    // Tras pulsar, el botón suelta el foco: así Espacio o Intro no lo vuelven a pulsar
    // y el teclado sigue siendo para el juego.
    // Si este mismo clic acaba de relanzar la música bloqueada, no se quita
    function pulsarBoton(boton) {
        if (performance.now() - ultimoRelanzo > 1000) cambiarActiva();
        boton.blur();
    }
    btnSonido.addEventListener("click", function() { pulsarBoton(btnSonido); });
    btnMusica.addEventListener("click", function() { pulsarBoton(btnMusica); });
    barraVolumen.addEventListener("change", function() { barraVolumen.blur(); });
    barraVolumen.addEventListener("input", function() {
        volumen = barraVolumen.value / 100;
        localStorage.setItem("lumi-volumen-musica", String(volumen));
        if (!activa && volumen > 0) {   // mover la barra vuelve a activar la música
            activa = true;
            localStorage.setItem("lumi-musica-activa", "si");
            arrancarMenu();
        }
        aplicarVolumen();
        aplicarVolumenMenu();
        mostrarControles();
    });
    mostrarControles();
    arrancarMenu();   // si el navegador lo permite, suena ya; si no, con el primer clic

    // Varias pestañas del mismo navegador (por ejemplo, dos jugadores para probar):
    // si se cambia el sonido o el volumen en una, las demás lo aplican también.
    window.addEventListener("storage", function(evento) {
        if (evento.key !== "lumi-volumen-musica" && evento.key !== "lumi-musica-activa") return;
        const v = Number(localStorage.getItem("lumi-volumen-musica"));
        if (v >= 0 && v <= 1 && localStorage.getItem("lumi-volumen-musica") !== null) volumen = v;
        activa = localStorage.getItem("lumi-musica-activa") !== "no";
        if (!activa && typeof Sonidos !== "undefined") Sonidos.callarTodo();
        if (!activa && !sonando) {
                clearInterval(temporizador);
            pista.pause();
        }
        if (!activa) { clearInterval(temporizadorMenu); menu.pause(); }
        aplicarVolumen();
        aplicarVolumenMenu();
        mostrarControles();
    });

    return {
        iniciar: iniciar,
        actualizar: actualizar,
        terminar: function() { parar(2500); },   // fin de la partida
        detener: function() { parar(600); },     // salir de la partida
        // Para los efectos de sonido (sonidos.js): mismo botón y mismo volumen
        estaActiva: function() { return activa && !silenciado(); },
        // CrazyGames (crazygames.js): silencia todo durante un anuncio o si su ajuste lo pide
        silenciar: function(motivo, si) {
            if (si) silencios.add(motivo); else silencios.delete(motivo);
            if (si && typeof Sonidos !== "undefined") Sonidos.callarTodo();
            aplicarVolumen();
            aplicarVolumenMenu();
        },
        volumenElegido: function() { return volumen; }
    };
})();
