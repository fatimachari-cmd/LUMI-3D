// ==========================================
// TUTORIAL (solo la primera partida)
// ==========================================
// Tres consejos cortos, uno detrás de otro, mientras se juega de verdad:
//   1. moverse   -> pasa al siguiente cuando el jugador se mueve
//   2. las luces -> cuando coge su primera luz
//   3. destello  -> cuando lo lanza
// y un mensaje final. Si un paso tarda mucho, pasa solo al siguiente.
// Se guarda en localStorage que ya se ha visto, así no vuelve a salir.
// Usa: socket (conexion.js) y teclas (juego.js).

(function() {
    const CLAVE = "lumiTutorialVisto";
    const ESPERA_INICIO = 2500;     // ms: después del cartel «¡A por las luces!»
    const PASO_MAXIMO = 15000;      // ms: si no lo hace, pasa al siguiente
    const DURA_FINAL = 4000;

    const marco = document.querySelector(".juego-marco");
    if (!marco) return;

    const esTactil = document.documentElement.classList.contains("tactil");

    const PASOS = [
        {
            texto: esTactil
                ? "Pon el dedo en la parte izquierda de la pantalla y arrástralo para moverte."
                : "Muévete con las flechas ← ↑ → ↓ o con W A S D.",
            evento: "mover"
        },
        {
            texto: "Coge las luces que brillan: +100 puntos. Las más grandes dan +300.",
            evento: "luz"
        },
        {
            texto: esTactil
                ? "Toca el botón redondo para lanzar el destello: bloquea a los rivales que estén cerca."
                : "Pulsa Espacio para lanzar el destello: bloquea a los rivales que estén cerca.",
            evento: "destello"
        },
        {
            texto: "Los cristales dan poderes. ¡Gana quien tenga más puntos en 3 minutos!",
            evento: null
        }
    ];

    // ----- Panel -----
    const panel = document.createElement("div");
    panel.className = "tutorial";
    panel.setAttribute("role", "status");
    panel.setAttribute("aria-live", "polite");
    panel.hidden = true;
    panel.innerHTML =
        '<span class="tutorial-paso"></span>' +
        '<p class="tutorial-texto"></p>' +
        '<button type="button" class="tutorial-saltar">' + t("Saltar") + '</button>';
    marco.appendChild(panel);

    const numero = panel.querySelector(".tutorial-paso");
    const texto = panel.querySelector(".tutorial-texto");
    const btnSaltar = panel.querySelector(".tutorial-saltar");

    let paso = -1;              // -1 = tutorial apagado
    let temporizador = null;

    function yaVisto() {
        try { return localStorage.getItem(CLAVE) === "si"; } catch (e) { return false; }
    }

    function marcarVisto() {
        try { localStorage.setItem(CLAVE, "si"); } catch (e) { /* sin localStorage: no pasa nada */ }
    }

    function terminar() {
        clearTimeout(temporizador);
        paso = -1;
        panel.hidden = true;
    }

    function mostrarPaso(n) {
        clearTimeout(temporizador);
        if (n >= PASOS.length) { terminar(); return; }
        paso = n;
        if (n === PASOS.length - 1) marcarVisto();     // ha llegado al final

        numero.textContent = (n + 1) + "/" + PASOS.length;
        texto.textContent = t(PASOS[n].texto);
        panel.hidden = false;
        panel.classList.remove("aparece");
        void panel.offsetWidth;                         // reinicia la animación
        panel.classList.add("aparece");

        const espera = PASOS[n].evento ? PASO_MAXIMO : DURA_FINAL;
        temporizador = setTimeout(function() { mostrarPaso(n + 1); }, espera);
    }

    // Lo que ha hecho el jugador: si es lo que pide el paso, siguiente
    function hecho(evento) {
        if (paso < 0 || PASOS[paso].evento !== evento) return;
        mostrarPaso(paso + 1);
    }

    btnSaltar.addEventListener("click", function() {
        marcarVisto();
        terminar();
    });

    // Empieza una partida: si es la primera, sale el tutorial
    socket.on("partidaIniciada", function() {
        terminar();
        if (yaVisto()) return;
        temporizador = setTimeout(function() { mostrarPaso(0); }, ESPERA_INICIO);
    });

    // Se acaba la partida (o sale): se esconde
    socket.on("partidaTerminada", terminar);
    new MutationObserver(function() {
        if (!document.body.classList.contains("jugando")) terminar();
    }).observe(document.body, { attributes: true, attributeFilter: ["class"] });

    // Moverse: teclado o joystick cambian las mismas teclas (juego.js)
    setInterval(function() {
        if (paso < 0) return;
        if (teclas.arriba || teclas.abajo || teclas.izquierda || teclas.derecha) hecho("mover");
    }, 200);

    socket.on("luzRecogida", function(datos) {
        if (datos && datos.idJugador === socket.id) hecho("luz");
    });

    socket.on("destello", function(datos) {
        if (datos && datos.idJugador === socket.id) hecho("destello");
    });
})();
