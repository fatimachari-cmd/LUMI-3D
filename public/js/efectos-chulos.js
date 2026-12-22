// ==========================================
// EFECTOS VISUALES EXTRA (solo decoración)
// ==========================================
// 1. Chispas doradas al pulsar los botones de los menús.
// 2. Una luciérnaga que sigue al ratón en los menús (solo con ratón).
// 3. Tarjetas de «¿Cómo quieres jugar?» que se inclinan en 3D con el ratón.
// 4. Cartel «¡A por las luces!» al empezar la partida.
// 5. Confeti al terminar la partida (mucho más si has ganado).
// 6. Chispas que salen de «Tus puntos» cada vez que ganas puntos.
// 7. Cuenta atrás grande en los últimos 10 segundos.
// 8. Aviso «👑 ... va en cabeza» cuando cambia el primero.
//
// No cambia nada del funcionamiento: no envía nada al servidor, no toca las
// teclas y todo deja pasar los clics (pointer-events: none).

(function() {
    const menosMovimiento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const conRaton = window.matchMedia("(pointer: fine)").matches;
    if (menosMovimiento) return;

    const COLORES = ["#FFE58A", "#FFC94D", "#FFF3C4", "#4FD1C5", "#F78FB3", "#A78BFA", "#B5E655"];

    // ----- Lienzo para chispas y confeti (encima de todo, no recibe clics) -----
    const lienzo = document.createElement("canvas");
    lienzo.className = "capa-efectos";
    lienzo.setAttribute("aria-hidden", "true");
    document.body.appendChild(lienzo);
    const ctx = lienzo.getContext("2d");
    let particulas = [];
    let animando = false;

    function ajustar() {
        const r = window.devicePixelRatio || 1;
        lienzo.width = innerWidth * r;
        lienzo.height = innerHeight * r;
        ctx.setTransform(r, 0, 0, r, 0, 0);
    }
    ajustar();
    window.addEventListener("resize", ajustar);

    function animar() {
        ctx.clearRect(0, 0, innerWidth, innerHeight);
        particulas = particulas.filter(function(p) { return p.vida > 0; });
        particulas.forEach(function(p) {
            p.vida -= 1;
            if (p.vida <= 0) return;
            p.vx *= p.roce;
            p.vy = p.vy * p.roce + p.gravedad;
            p.x += p.vx;
            p.y += p.vy;
            p.giro += p.vgiro;
            const alfa = Math.max(0, Math.min(1, p.vida / 25));
            ctx.globalAlpha = alfa;
            ctx.fillStyle = p.color;
            if (p.tipo === "confeti") {
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.giro);
                ctx.fillRect(-p.t / 2, -p.t / 4, p.t, p.t / 2 * Math.abs(Math.cos(p.giro * 2)) + 1);
                ctx.restore();
            } else {
                ctx.shadowColor = p.color;
                ctx.shadowBlur = 8;
                ctx.beginPath();
                ctx.arc(p.x, p.y, Math.max(0.1, p.t * alfa), 0, Math.PI * 2);
                ctx.fill();
                ctx.shadowBlur = 0;
            }
        });
        ctx.globalAlpha = 1;
        if (particulas.length > 0) requestAnimationFrame(animar);
        else { animando = false; ctx.clearRect(0, 0, innerWidth, innerHeight); }
    }

    function arrancar() {
        if (!animando) { animando = true; requestAnimationFrame(animar); }
    }

    // ----- 1. Chispas al pulsar un botón -----
    function chispas(x, y, cantidad) {
        for (let i = 0; i < cantidad; i++) {
            const angulo = Math.random() * Math.PI * 2;
            const fuerza = 2 + Math.random() * 4;
            particulas.push({
                tipo: "chispa", x: x, y: y,
                vx: Math.cos(angulo) * fuerza, vy: Math.sin(angulo) * fuerza - 1,
                roce: 0.92, gravedad: 0.08, giro: 0, vgiro: 0,
                t: 1.5 + Math.random() * 2.5, vida: 35 + Math.random() * 25,
                color: COLORES[Math.floor(Math.random() * 3)]
            });
        }
        arrancar();
    }

    document.addEventListener("pointerdown", function(event) {
        if (document.body.classList.contains("jugando")) return;   // en la partida, nada
        const boton = event.target.closest(".btn, .tarjeta button, .btn-icono");
        if (!boton || boton.disabled) return;
        chispas(event.clientX, event.clientY, 22);
    });

    // ----- 2. Luciérnaga que sigue al ratón (solo menús y solo con ratón) -----
    if (conRaton) {
        const luz = document.createElement("span");
        luz.className = "luciernaga-raton";
        luz.setAttribute("aria-hidden", "true");
        document.body.appendChild(luz);
        let rx = innerWidth / 2, ry = innerHeight / 2, lx = rx, ly = ry, visible = false;
        document.addEventListener("pointermove", function(event) {
            if (event.pointerType !== "mouse") return;
            rx = event.clientX; ry = event.clientY;
            if (!visible) { visible = true; luz.classList.add("visible"); }
        });
        document.addEventListener("pointerleave", function() { visible = false; luz.classList.remove("visible"); });
        (function seguir(t) {
            // Va un poco por detrás del ratón y revolotea
            lx += (rx + 14 + Math.sin(t / 300) * 8 - lx) * 0.12;
            ly += (ry - 12 + Math.cos(t / 260) * 8 - ly) * 0.12;
            luz.style.transform = "translate(" + lx + "px, " + ly + "px)";
            requestAnimationFrame(seguir);
        })(0);
    }

    // ----- 3. Tarjetas que se inclinan en 3D -----
    if (conRaton) {
        document.querySelectorAll(".tarjeta").forEach(function(tarjeta) {
            tarjeta.addEventListener("pointermove", function(event) {
                const r = tarjeta.getBoundingClientRect();
                const px = (event.clientX - r.left) / r.width - 0.5;
                const py = (event.clientY - r.top) / r.height - 0.5;
                tarjeta.style.setProperty("--giro-x", (-py * 10).toFixed(2) + "deg");
                tarjeta.style.setProperty("--giro-y", (px * 12).toFixed(2) + "deg");
                tarjeta.style.setProperty("--luz-x", ((px + 0.5) * 100).toFixed(0) + "%");
                tarjeta.style.setProperty("--luz-y", ((py + 0.5) * 100).toFixed(0) + "%");
            });
            tarjeta.addEventListener("pointerleave", function() {
                tarjeta.style.removeProperty("--giro-x");
                tarjeta.style.removeProperty("--giro-y");
            });
        });
    }

    // ----- 4. Cartel al empezar la partida -----
    const marco = document.querySelector(".juego-marco");
    const cartel = document.createElement("div");
    cartel.className = "cartel-inicio";
    cartel.setAttribute("aria-hidden", "true");
    cartel.innerHTML = '<span class="cartel-inicio-texto">' + t("¡A por las luces!") + '</span>';
    if (marco) marco.appendChild(cartel);

    let estabaJugando = document.body.classList.contains("jugando");
    new MutationObserver(function() {
        const jugando = document.body.classList.contains("jugando");
        if (jugando && !estabaJugando && marco) {
            cartel.classList.remove("mostrar");
            void cartel.offsetWidth;   // reinicia la animación
            cartel.classList.add("mostrar");
        }
        estabaJugando = jugando;
    }).observe(document.body, { attributes: true, attributeFilter: ["class"] });

    // ----- 5. Confeti al terminar -----
    function confeti(cantidad) {
        for (let i = 0; i < cantidad; i++) {
            const desdeIzquierda = i % 2 === 0;
            particulas.push({
                tipo: "confeti",
                x: desdeIzquierda ? -10 : innerWidth + 10,
                y: innerHeight * (0.5 + Math.random() * 0.4),
                vx: (desdeIzquierda ? 1 : -1) * (6 + Math.random() * 9),
                vy: -(9 + Math.random() * 9),
                roce: 0.985, gravedad: 0.22,
                giro: Math.random() * 6, vgiro: (Math.random() - 0.5) * 0.4,
                t: 7 + Math.random() * 6, vida: 160 + Math.random() * 80,
                color: COLORES[Math.floor(Math.random() * COLORES.length)]
            });
        }
        arrancar();
    }

    const finPartida = document.getElementById("finPartida");
    const titulo = document.getElementById("tituloFinPartida");
    if (finPartida && titulo) {
        new MutationObserver(function() {
            if (finPartida.hidden) return;
            const texto = titulo.textContent;
            if (texto === t("¡Has ganado!")) {
                confeti(160);
                setTimeout(function() { confeti(90); }, 700);
            } else if (texto !== t("Sin ganador")) {
                confeti(60);
            }
        }).observe(finPartida, { attributes: true, attributeFilter: ["hidden"] });
    }

    // ----- 6. Chispas desde «Tus puntos» al ganar puntos -----
    const cajaPuntos = document.querySelector(".hud-puntos");
    let misPuntosAntes = 0;
    function misPuntosAhora() {
        try {
            const yo = jugadoresJuego.find(function(j) { return j.id === socket.id; });
            return yo ? yo.puntos : 0;
        } catch (e) { return 0; }
    }
    if (cajaPuntos) {
        new MutationObserver(function() {
            if (!cajaPuntos.classList.contains("subiendo")) return;
            const ahora = misPuntosAhora();
            const ganados = ahora - misPuntosAntes;
            misPuntosAntes = ahora;
            if (ganados <= 0) return;
            const r = cajaPuntos.getBoundingClientRect();
            chispas(r.right - 24, r.top + r.height / 2, ganados >= 1000 ? 70 : ganados >= 300 ? 36 : 18);
            if (ganados >= 1000) {
                cajaPuntos.classList.remove("gran-premio");
                void cajaPuntos.offsetWidth;
                cajaPuntos.classList.add("gran-premio");
            }
        }).observe(cajaPuntos, { attributes: true, attributeFilter: ["class"] });
    }

    // ----- 7. Cuenta atrás grande en los últimos 10 segundos -----
    const tiempo = document.getElementById("tiempoJuego");
    const cuenta = document.createElement("div");
    cuenta.className = "cuenta-final";
    cuenta.setAttribute("aria-hidden", "true");
    if (marco) marco.appendChild(cuenta);
    if (tiempo) {
        let ultimo = "";
        new MutationObserver(function() {
            const texto = tiempo.textContent;
            if (texto === ultimo) return;
            ultimo = texto;
            const m = /^0:0(\d)$/.exec(texto) || (texto === "0:10" ? [null, "10"] : null);
            if (!m || m[1] === "0" || !document.body.classList.contains("jugando")) return;
            cuenta.textContent = m[1];
            cuenta.classList.remove("late");
            void cuenta.offsetWidth;
            cuenta.classList.add("late");
        }).observe(tiempo, { childList: true, characterData: true, subtree: true });
    }

    // ----- 8. Aviso cuando cambia quién va primero -----
    const marcador = document.getElementById("marcadorJuego");
    const aviso = document.createElement("div");
    aviso.className = "aviso-lider";
    aviso.setAttribute("aria-hidden", "true");
    if (marco) marco.appendChild(aviso);
    let lider = "";
    if (marcador) {
        new MutationObserver(function() {
            const primero = marcador.querySelector("li");
            if (!primero) return;
            const nombre = (primero.querySelector(".marcador-nombre") || {}).textContent || "";
            const puntos = (primero.querySelector(".marcador-puntos") || {}).textContent || "0";
            if (puntos === "0") { lider = ""; return; }   // al empezar nadie va en cabeza
            if (nombre === lider) return;
            lider = nombre;
            aviso.textContent = t("👑 ¡{nombre} va en cabeza!", { nombre: nombre });
            aviso.classList.remove("mostrar");
            void aviso.offsetWidth;
            aviso.classList.add("mostrar");
        }).observe(marcador, { childList: true });
    }

    // Al empezar una partida nueva, todo a cero
    new MutationObserver(function() {
        if (document.body.classList.contains("jugando")) return;
        misPuntosAntes = 0;
        lider = "";
    }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
})();

