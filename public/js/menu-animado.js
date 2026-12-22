// ==========================================
// MENÚS CON ASPECTO DE VIDEOJUEGO (solo decoración)
// ==========================================
// 1. Luciérnagas que vuelan por detrás de los menús.
// 2. En la sala de espera, cada jugador aparece con su explorador y su color.
//
// No cambia nada del funcionamiento: no toca los botones, las salas ni el
// servidor. Usa las mismas piezas LPC que el juego, sin modificarlas.

(function() {
    const RUTA = "assets/img/lpc/personajes/";
    const PIEZAS = ["cuerpo", "botas", "pantalon", "camisa", "chaleco", "cinturon", "cabeza", "pelo", "gorra"];
    const COLOR_CHALECO = { 1: "teal", 2: "pink", 3: "lavender", 4: "green" };   // igual que juego.js
    const FILA_ABAJO = 2;
    const menosMovimiento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // ----- 1. Luciérnagas -----
    const capa = document.createElement("div");
    capa.className = "luciernagas-menu";
    capa.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 26; i++) {
        const l = document.createElement("span");
        l.style.left = (Math.random() * 100).toFixed(1) + "%";
        l.style.top = (Math.random() * 100).toFixed(1) + "%";
        l.style.setProperty("--x", (Math.random() * 160 - 80).toFixed(0) + "px");
        l.style.setProperty("--y", (Math.random() * -160 - 40).toFixed(0) + "px");
        l.style.animationDuration = (7 + Math.random() * 9).toFixed(1) + "s, " + (1.5 + Math.random() * 2.5).toFixed(1) + "s";
        l.style.animationDelay = (-Math.random() * 12).toFixed(1) + "s, " + (-Math.random() * 3).toFixed(1) + "s";
        const t = 3 + Math.random() * 4;
        l.style.width = l.style.height = t.toFixed(1) + "px";
        capa.appendChild(l);
    }
    document.body.prepend(capa);

    // ----- Montar las hojas de los exploradores (como en juego.js) -----
    const imagenes = {};
    const hojas = {};
    let pendientes = 0;

    function cargar(nombre, ruta) {
        pendientes++;
        const img = new Image();
        img.onload = img.onerror = function() {
            pendientes--;
            if (pendientes === 0) montarTodas();
        };
        img.src = ruta;
        imagenes[nombre] = img;
    }

    PIEZAS.forEach(function(p) { if (p !== "chaleco") cargar(p, RUTA + p + ".png"); });
    cargar("mochila", RUTA + "mochila.png");
    Object.keys(COLOR_CHALECO).forEach(function(n) { cargar("chaleco" + n, RUTA + "chaleco-" + COLOR_CHALECO[n] + ".png"); });

    function montar(numero) {
        const hoja = document.createElement("canvas");
        hoja.width = 576;
        hoja.height = 256;
        const h = hoja.getContext("2d");
        h.drawImage(imagenes.mochila, 0, 128, 576, 64, 0, 128, 576, 64);   // detrás, mirando abajo
        PIEZAS.forEach(function(p) {
            const img = p === "chaleco" ? imagenes["chaleco" + numero] : imagenes[p];
            if (img && img.naturalWidth) h.drawImage(img, 0, 0);
        });
        h.drawImage(imagenes.mochila, 0, 0, 576, 128, 0, 0, 576, 128);
        h.drawImage(imagenes.mochila, 0, 192, 576, 64, 0, 192, 576, 64);
        return hoja;
    }

    // Lienzos que hay que animar: { canvas, color, desfase }
    const lienzos = [];

    function nuevoLienzo(color, tam, desfase) {
        const c = document.createElement("canvas");
        c.width = 64;
        c.height = 64;
        c.className = "explorador-menu";
        c.style.width = c.style.height = tam + "px";
        c.setAttribute("aria-hidden", "true");
        lienzos.push({ canvas: c, color: color, desfase: desfase || 0, quieto: false });
        return c;
    }

    function dibujar(tiempo) {
        for (let i = lienzos.length - 1; i >= 0; i--) {
            const l = lienzos[i];
            if (!l.canvas.isConnected) { lienzos.splice(i, 1); continue; }
            const hoja = hojas[l.color];
            if (!hoja || l.canvas.offsetParent === null) continue;   // sin hoja o pantalla oculta
            const fotograma = (menosMovimiento || l.quieto) ? 0 : 1 + Math.floor(tiempo / 110 + l.desfase) % 8;
            const g = l.canvas.getContext("2d");
            g.clearRect(0, 0, 64, 64);
            g.drawImage(hoja, fotograma * 64, FILA_ABAJO * 64, 64, 64, 0, 0, 64, 64);
        }
        requestAnimationFrame(dibujar);
    }

    // ----- 2. Sala de espera: explorador y color de cada jugador -----
    const lista = document.getElementById("listaJugadores");
    function decorarLista() {
        observador.disconnect();
        Array.prototype.forEach.call(lista.children, function(li, i) {
            const color = i + 1;   // el servidor da el color según el orden de llegada
            li.style.setProperty("--color", "var(--color-j" + color + ")");
            if (li.classList.contains("ocupado") && !li.querySelector(".explorador-menu")) {
                const avatar = document.createElement("span");
                avatar.className = "avatar-jugador";
                avatar.appendChild(nuevoLienzo(color, 44, i * 2));
                li.prepend(avatar);
            }
        });
        observador.observe(lista, { childList: true });
    }
    const observador = new MutationObserver(decorarLista);
    if (lista) {
        observador.observe(lista, { childList: true });
        decorarLista();
    }

    // Para el podio del final (juego.js): explorador quieto, mirando de frente
    window.LumiExplorador = function(color, tam) {
        const c = nuevoLienzo(color, tam, 0);
        lienzos[lienzos.length - 1].quieto = true;
        return c;
    };

    function montarTodas() {
        Object.keys(COLOR_CHALECO).forEach(function(n) { hojas[n] = montar(n); });
        requestAnimationFrame(dibujar);
    }
})();
