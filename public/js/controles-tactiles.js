// ==========================================
// CONTROLES TÁCTILES (móviles y tablets)
// ==========================================
// En una pantalla táctil no hay teclado. Se añaden:
//   - un JOYSTICK flotante: pones el pulgar en cualquier sitio de la mitad
//     izquierda, el joystick aparece debajo y lo arrastras hacia donde quieres ir;
//   - un BOTÓN DE DESTELLO redondo, con un anillo que muestra su carga.
// Solo aparecen en pantallas táctiles.
//
// No cambian nada del juego: imitan las mismas teclas que ya usa juego.js
// (flechas para moverse y Espacio para el destello). Así el servidor, el
// multijugador y las colisiones funcionan exactamente igual que con teclado.

(function() {
    const esTactil = window.matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
    if (!esTactil) return;

    document.documentElement.classList.add("tactil");

    const marco = document.querySelector(".juego-marco");
    const avisoSalir = document.getElementById("avisoSalir");
    if (!marco) return;

    // ----- Crear los controles -----
    const controles = document.createElement("div");
    controles.className = "controles-tactiles";
    controles.innerHTML =
        '<div class="zona-joystick" aria-label="' + t("Moverse: arrastra el dedo") + '">' +
            '<div class="joystick">' +
                '<span class="joystick-base"></span>' +
                '<span class="joystick-palanca"></span>' +
            '</div>' +
        '</div>' +
        '<button type="button" class="boton-destello" aria-label="' + t("Destello") + '">' +
            '<span class="boton-destello-anillo"></span>' +
            '<span class="boton-destello-icono">⚡</span>' +
        '</button>';
    // Antes de los avisos, para que «Abandonar» y el final queden por encima
    marco.insertBefore(controles, avisoSalir);

    const zona = controles.querySelector(".zona-joystick");
    const joystick = controles.querySelector(".joystick");
    const palanca = controles.querySelector(".joystick-palanca");
    const botonDestello = controles.querySelector(".boton-destello");

    // ----- Imitar el teclado -----
    const TECLA = { arriba: "ArrowUp", abajo: "ArrowDown", izquierda: "ArrowLeft", derecha: "ArrowRight" };
    let pulsadas = { arriba: false, abajo: false, izquierda: false, derecha: false };

    function enviarTecla(tipo, tecla) {
        document.dispatchEvent(new KeyboardEvent(tipo, { key: tecla, bubbles: true, cancelable: true }));
    }

    function aplicar(nuevas) {
        for (const dir in TECLA) {
            if (nuevas[dir] !== pulsadas[dir]) enviarTecla(nuevas[dir] ? "keydown" : "keyup", TECLA[dir]);
        }
        pulsadas = nuevas;
    }

    function soltarTodo() {
        aplicar({ arriba: false, abajo: false, izquierda: false, derecha: false });
    }

    // ----- Joystick flotante -----
    let dedo = null;
    let centroX = 0, centroY = 0;

    function radioJoystick() {
        return joystick.offsetWidth / 2;
    }

    function colocarJoystick(x, y) {
        const caja = zona.getBoundingClientRect();
        const r = radioJoystick();
        // Que no se salga de la zona
        centroX = Math.min(Math.max(x, caja.left + r), caja.right - r);
        centroY = Math.min(Math.max(y, caja.top + r), caja.bottom - r);
        joystick.style.left = (centroX - caja.left) + "px";
        joystick.style.top = (centroY - caja.top) + "px";
    }

    function moverPalanca(x, y) {
        const r = radioJoystick();
        let dx = x - centroX;
        let dy = y - centroY;
        const distancia = Math.hypot(dx, dy);
        const maximo = r * 0.62;
        if (distancia > maximo) {
            dx = dx / distancia * maximo;
            dy = dy / distancia * maximo;
        }
        palanca.style.transform = "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px))";

        // 8 direcciones, con una pequeña zona muerta en el centro
        const nuevas = { arriba: false, abajo: false, izquierda: false, derecha: false };
        if (distancia > r * 0.22) {
            const angulo = Math.atan2(y - centroY, x - centroX) * 180 / Math.PI;   // 0 = derecha, 90 = abajo
            nuevas.derecha   = angulo > -67.5 && angulo < 67.5;
            nuevas.abajo     = angulo > 22.5 && angulo < 157.5;
            nuevas.izquierda = angulo > 112.5 || angulo < -112.5;
            nuevas.arriba    = angulo > -157.5 && angulo < -22.5;
        }
        aplicar(nuevas);
    }

    function volverAlSitio() {
        joystick.classList.remove("activo");
        joystick.style.left = "";
        joystick.style.top = "";
        palanca.style.transform = "";
    }

    zona.addEventListener("pointerdown", function(event) {
        if (dedo !== null) return;
        event.preventDefault();
        dedo = event.pointerId;
        zona.setPointerCapture(dedo);
        joystick.classList.add("activo");
        colocarJoystick(event.clientX, event.clientY);
        moverPalanca(event.clientX, event.clientY);
    });
    zona.addEventListener("pointermove", function(event) {
        if (event.pointerId === dedo) moverPalanca(event.clientX, event.clientY);
    });
    function terminar(event) {
        if (event.pointerId !== dedo) return;
        dedo = null;
        soltarTodo();
        volverAlSitio();
    }
    zona.addEventListener("pointerup", terminar);
    zona.addEventListener("pointercancel", terminar);
    zona.addEventListener("lostpointercapture", terminar);

    // ----- Botón del destello: como pulsar Espacio -----
    botonDestello.addEventListener("pointerdown", function(event) {
        event.preventDefault();
        botonDestello.classList.add("pulsado");
        if (navigator.vibrate && botonDestello.classList.contains("lista")) navigator.vibrate(30);
        enviarTecla("keydown", " ");
        enviarTecla("keyup", " ");
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function(tipo) {
        botonDestello.addEventListener(tipo, function() { botonDestello.classList.remove("pulsado"); });
    });

    // El anillo del botón copia la barra del destello que ya actualiza juego.js
    const barraEnergia = document.getElementById("barraEnergia");
    const hudEnergia = document.getElementById("hudEnergia");
    function copiarCarga() {
        const carga = parseFloat(barraEnergia.style.width);
        botonDestello.style.setProperty("--carga", isNaN(carga) ? 100 : carga);
        botonDestello.classList.toggle("lista", hudEnergia.classList.contains("lista"));
        botonDestello.classList.toggle("bloqueado", hudEnergia.classList.contains("agotada"));
    }
    if (barraEnergia && hudEnergia) {
        const observador = new MutationObserver(copiarCarga);
        observador.observe(barraEnergia, { attributes: true, attributeFilter: ["style"] });
        observador.observe(hudEnergia, { attributes: true, attributeFilter: ["class"] });
        copiarCarga();
    }

    // Si la app pasa a segundo plano, se suelta todo
    document.addEventListener("visibilitychange", function() {
        if (document.hidden) { soltarTodo(); dedo = null; volverAlSitio(); }
    });
})();
