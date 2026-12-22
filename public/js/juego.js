// ==========================================
// PANTALLA DEL JUEGO: mapa e interfaz
// ==========================================
// Usa: socket (conexion.js), pantallaOpciones, tituloOpciones (navegacion.js)
// y pantallaLobby (lobby.js). Por eso se carga después de ellos.
//
// Dibuja el mapa que envía el servidor con una cámara que sigue a tu explorador.
// Cada partida tiene un mapa generado nuevo (su suelo y sus paredes se dibujan
// en mapa-generado.js); si el servidor no pudiera generarlo, llega el bosque
// fijo de antes (server/mapa-lpc.json) y se dibuja como siempre. Cada navegador tiene su propia cámara;
// las posiciones de los jugadores son siempre coordenadas del mundo (2048 x 1280).
// El servidor mueve a los jugadores, reparte las luces y lleva el tiempo;
// este archivo solo envía las teclas pulsadas y dibuja lo que llega.
// Los jugadores son exploradores LPC (assets/img/lpc/personajes, ver CREDITS.md)
// acompañados por una pequeña luciérnaga.


// ----- Elementos del HTML -----
const pantallaJuego = document.getElementById("pantalla-juego");
const canvasMapa = document.getElementById("mapaJuego");
const ctx = canvasMapa.getContext("2d");
const tiempoJuego = document.getElementById("tiempoJuego");
const misPuntos = document.getElementById("misPuntos");
const marcadorJuego = document.getElementById("marcadorJuego");
const btnAcercar = document.getElementById("btnAcercar");
const btnAlejar = document.getElementById("btnAlejar");
const textoZoom = document.getElementById("textoZoom");
const btnSalirJuego = document.getElementById("btnSalirJuego");
const avisoSalir = document.getElementById("avisoSalir");
const btnSeguirJugando = document.getElementById("btnSeguirJugando");
const btnAbandonar = document.getElementById("btnAbandonar");
const finPartida = document.getElementById("finPartida");
const tituloFinPartida = document.getElementById("tituloFinPartida");
const textoFinPartida = document.getElementById("textoFinPartida");
const rankingFinal = document.getElementById("rankingFinal");
const btnVolverSala = document.getElementById("btnVolverSala");


// ----- Estado de la partida (lo envía el servidor) -----
let mapa = null;
let jugadoresJuego = [];
let tiempoRestante = 0;
let juegoActivo = false;
let fondoMapa = null; // canvas del tamaño del mundo con el suelo ya dibujado
let luces = [];        // luces activas: { id, x, y, especial }
let textosPuntos = []; // "+100" / "+300" que suben y se desvanecen
let puntosMostrados = 0;  // lo que enseña «Tus puntos» mientras sube hasta el total real
let puntosObjetivo = 0;
let firmaMarcador = ""; // para rehacer el marcador solo cuando cambia



// ==========================================
// CÁMARA
// ==========================================
// La cámara es la esquina superior izquierda de lo que se ve, en coordenadas
// del mundo. Es solo de este navegador: no se envía al servidor.
// El canvas mide siempre 1600 x 900. Con zoom 1 cada píxel del mundo es un
// píxel del canvas; con zoom 2 se ve la mitad de mundo, el doble de grande.
// El zoom solo cambia el dibujo: posiciones, velocidad y choques no cambian.
const VISTA_ANCHO = canvasMapa.width;
const VISTA_ALTO = canvasMapa.height;
const SUAVIDAD_CAMARA = 6;   // cuanto más alto, más rápido alcanza al jugador

const camara = { x: 0, y: 0 };
let ultimoTiempo = null;

// ----- Zoom -----
const NIVELES_ZOOM = [0.75, 1, 1.25, 1.5, 2];
const SUAVIDAD_ZOOM = 12;    // el cambio de zoom dura unas décimas de segundo
let nivelZoom = 1;           // posición en NIVELES_ZOOM (empieza en 1x)
let zoom = 1;                // zoom con el que se dibuja ahora (se acerca al nivel elegido)

// Cuánto mundo cabe en pantalla con el zoom actual
function anchoVista() { return VISTA_ANCHO / zoom; }
function altoVista() { return VISTA_ALTO / zoom; }

// La cámara no enseña lo que hay fuera del mapa. Si con poco zoom el mapa es
// más pequeño que la pantalla, se queda centrado.
function limitarEje(valor, tamanoMapa, tamanoVista) {
    if (tamanoVista >= tamanoMapa) return (tamanoMapa - tamanoVista) / 2;
    return Math.max(0, Math.min(tamanoMapa - tamanoVista, valor));
}

function limitarCamara(x, y) {
    return {
        x: limitarEje(x, mapa.ancho, anchoVista()),
        y: limitarEje(y, mapa.alto, altoVista())
    };
}

// Dónde debería estar la cámara: con mi explorador en el centro
function objetivoCamara() {
    const yo = buscarYo();
    if (!yo) return { x: camara.x, y: camara.y };
    return limitarCamara(yo.x - anchoVista() / 2, yo.y - altoVista() / 2);
}

// Cambia el nivel de zoom (+1 acercar, -1 alejar)
function cambiarZoom(paso) {
    nivelZoom = Math.max(0, Math.min(NIVELES_ZOOM.length - 1, nivelZoom + paso));
    actualizarBotonesZoom();
}

// Acerca poco a poco el zoom al nivel elegido. El punto del centro de la
// pantalla no se mueve, así el personaje sigue en el centro mientras cambia.
function moverZoom(segundos) {
    const destino = NIVELES_ZOOM[nivelZoom];
    if (zoom === destino) return;
    const centroX = camara.x + anchoVista() / 2;
    const centroY = camara.y + altoVista() / 2;
    zoom += (destino - zoom) * (1 - Math.exp(-SUAVIDAD_ZOOM * segundos));
    if (Math.abs(destino - zoom) < 0.002) zoom = destino;  // al final, el nivel exacto
    const limitada = limitarCamara(centroX - anchoVista() / 2, centroY - altoVista() / 2);
    camara.x = limitada.x;
    camara.y = limitada.y;
}

// Pasa un punto del mundo a píxeles del canvas (para nombres y textos,
// que se dibujan siempre del mismo tamaño aunque cambie el zoom)
const vistaDibujada = { x: 0, y: 0 };   // esquina que se ha dibujado en este fotograma

function aPantalla(x, y) {
    return { x: (x - vistaDibujada.x) * zoom, y: (y - vistaDibujada.y) * zoom };
}

// Botones + y -: se desactivan en el zoom mínimo y máximo
function actualizarBotonesZoom() {
    btnAlejar.disabled = nivelZoom === 0;
    btnAcercar.disabled = nivelZoom === NIVELES_ZOOM.length - 1;
    textoZoom.textContent = String(NIVELES_ZOOM[nivelZoom]).replace(".", ",") + "x";
}

// Al empezar, la cámara aparece directamente sobre mí (sin barrido).
// Se conserva el zoom que el jugador eligió en la partida anterior.
function colocarCamara() {
    zoom = NIVELES_ZOOM[nivelZoom];
    actualizarBotonesZoom();
    const objetivo = objetivoCamara();
    camara.x = objetivo.x;
    camara.y = objetivo.y;
}

// En cada fotograma se acerca un poco al objetivo. Con Math.exp el
// movimiento es igual de suave a 60 o a 144 fotogramas por segundo.
function moverCamara(segundos) {
    const objetivo = objetivoCamara();
    const paso = 1 - Math.exp(-SUAVIDAD_CAMARA * segundos);
    camara.x += (objetivo.x - camara.x) * paso;
    camara.y += (objetivo.y - camara.y) * paso;
}


// ==========================================
// IMÁGENES
// ==========================================
const RUTA_IMG = "assets/img/juego/";
const RUTA_LPC = "assets/img/lpc/";

const imagenes = { corona: RUTA_IMG + "corona.svg" };
const hojas = {};          // hojas de sprites LPC (se cargan al llegar el mapa)
let imagenesListas = false;

// Carga las imágenes de "rutas" en "destino" y avisa cuando estén todas
function cargarImagenes(rutas, destino, alTerminar) {
    const nombres = Object.keys(rutas);
    let cargadas = 0;

    nombres.forEach(function(nombre) {
        const img = new Image();
        img.onload = function() {
            cargadas++;
            if (cargadas === nombres.length) alTerminar();
        };
        img.src = rutas[nombre];
        destino[nombre] = img;
    });
}

cargarImagenes({ corona: imagenes.corona }, imagenes, function() {});

// ----- Exploradores -----
// Cada pieza es una hoja "caminar" de 576 x 256: 9 fotogramas de 64 x 64 por fila.
// Filas: 0 arriba, 1 izquierda, 2 abajo, 3 derecha. El fotograma 0 es "quieto".
const RUTA_PERSONAJES = RUTA_LPC + "personajes/";
const PIEZAS = ["cuerpo", "botas", "pantalon", "camisa", "chaleco", "cinturon", "cabeza", "pelo", "gorra"];
const COLOR_CHALECO = { 1: "teal", 2: "pink", 3: "lavender", 4: "green" };  // mismo orden que --color-j1..4
const piezas = {};
const hojasExplorador = {};   // una hoja ya montada por cada color de jugador

function cargarExploradores(alTerminar) {
    if (Object.keys(hojasExplorador).length > 0) { alTerminar(); return; }
    const rutas = { mochila: RUTA_PERSONAJES + "mochila.png" };
    PIEZAS.forEach(function(p) { if (p !== "chaleco") rutas[p] = RUTA_PERSONAJES + p + ".png"; });
    Object.keys(COLOR_CHALECO).forEach(function(n) {
        rutas["chaleco" + n] = RUTA_PERSONAJES + "chaleco-" + COLOR_CHALECO[n] + ".png";
    });
    cargarImagenes(rutas, piezas, function() {
        Object.keys(COLOR_CHALECO).forEach(function(n) { hojasExplorador[n] = montarExplorador(n); });
        alTerminar();
    });
}

// Junta las piezas (sin cambiarlas) en una sola hoja: así en cada fotograma
// se dibuja una imagen por jugador y no diez.
function montarExplorador(numero) {
    const hoja = document.createElement("canvas");
    hoja.width = 576;
    hoja.height = 256;
    const h = hoja.getContext("2d");
    // La mochila va detrás del cuerpo cuando mira hacia abajo (fila 2)
    h.drawImage(piezas.mochila, 0, 128, 576, 64, 0, 128, 576, 64);
    PIEZAS.forEach(function(p) {
        h.drawImage(p === "chaleco" ? piezas["chaleco" + numero] : piezas[p], 0, 0);
    });
    // ...y delante en las demás direcciones
    h.drawImage(piezas.mochila, 0, 0, 576, 128, 0, 0, 576, 128);
    h.drawImage(piezas.mochila, 0, 192, 576, 64, 0, 192, 576, 64);
    return hoja;
}

// Carga las hojas LPC que indica el mapa (solo la primera vez)
function cargarHojas(alTerminar) {
    if (Object.keys(hojas).length > 0) { alTerminar(); return; }
    const rutas = {};
    Object.keys(mapa.hojas).forEach(function(nombre) { rutas[nombre] = RUTA_LPC + mapa.hojas[nombre]; });
    cargarImagenes(rutas, hojas, alTerminar);
}


// ==========================================
// FUNCIONES DE APOYO
// ==========================================

// Lee un color de las variables CSS (--color-j1, --color-j2...)
function colorJugador(numero) {
    return getComputedStyle(document.documentElement)
        .getPropertyValue("--color-j" + numero).trim();
}

// 180000 ms -> "3:00"
function formatearTiempo(ms) {
    const segundos = Math.max(0, Math.ceil(ms / 1000));
    const min = Math.floor(segundos / 60);
    const seg = segundos % 60;
    return min + ":" + (seg < 10 ? "0" : "") + seg;
}

// Números "aleatorios" que siempre salen iguales.
// Así la hierba del suelo se ve igual en todos los ordenadores.
let semilla = 7;
function aleatorio() {
    semilla = (semilla * 9301 + 49297) % 233280;
    return semilla / 233280;
}

// Mi jugador (el de este navegador)
function buscarYo() {
    return jugadoresJuego.find(function(j) { return j.id === socket.id; });
}

// El jugador que va ganando (null si nadie tiene puntos o hay empate)
function buscarLider() {
    let lider = null;
    let empate = false;

    jugadoresJuego.forEach(function(j) {
        if (j.puntos === 0) return;
        if (!lider || j.puntos > lider.puntos) {
            lider = j;
            empate = false;
        } else if (j.puntos === lider.puntos) {
            empate = true;
        }
    });

    return empate ? null : lider;
}


// ==========================================
// DIBUJO DEL MAPA
// ==========================================

// Dibuja un sprite LPC con su base (pie) en (x, y).
// "volteado" lo dibuja en espejo: así dos árboles iguales no se ven idénticos.
function dibujarSprite(destino, nombre, x, y, escala, volteado) {
    const s = mapa.sprites[nombre];   // [hoja, x, y, ancho, alto]
    const w = s[3] * escala, h = s[4] * escala;
    if (volteado) {
        destino.save();
        destino.translate(Math.round(x), 0);
        destino.scale(-1, 1);
        destino.drawImage(hojas[s[0]], s[1], s[2], s[3], s[4],
            Math.round(-w / 2), Math.round(y - h), Math.round(w), Math.round(h));
        destino.restore();
        return;
    }
    destino.drawImage(hojas[s[0]], s[1], s[2], s[3], s[4],
        Math.round(x - w / 2), Math.round(y - h), Math.round(w), Math.round(h));
}

// ¿Es un árbol? (los grandes y los pequeños)
function esArbol(nombre) {
    const hoja = mapa.sprites[nombre][0];
    return hoja === "arboles" || hoja === "arbolesClaros" || nombre.indexOf("arbolPeq") === 0;
}

// ¿Hay terreno en esta celda? Fuera del mapa seguimos el terreno.
function hayTerreno(rejilla, c, f) {
    if (f < 0 || f >= mapa.filas || c < 0 || c >= mapa.columnas) return true;
    return rejilla[f][c] === "1";
}

// Autotile LPC: cada celda de 16 px elige un trozo del bloque de terreno
// (96 x 192) según qué vecinas tienen el mismo terreno.
function dibujarTerreno(destino, rejilla, bx, by) {
    const tam = mapa.celda;
    for (let f = 0; f < mapa.filas; f++) {
        for (let c = 0; c < mapa.columnas; c++) {
            if (rejilla[f][c] !== "1") continue;
            const arriba = hayTerreno(rejilla, c, f - 1), abajo = hayTerreno(rejilla, c, f + 1);
            const izq = hayTerreno(rejilla, c - 1, f), der = hayTerreno(rejilla, c + 1, f);
            const pc = c % 2, pf = f % 2;   // para alternar trozos y que la textura continúe
            let o;
            if (!arriba && !izq) o = [0, 64];               // esquinas exteriores
            else if (!arriba && !der) o = [80, 64];
            else if (!abajo && !izq) o = [0, 144];
            else if (!abajo && !der) o = [80, 144];
            else if (!arriba) o = [pc ? 48 : 32, 64];       // bordes
            else if (!abajo) o = [pc ? 48 : 32, 144];
            else if (!izq) o = [0, pf ? 112 : 96];
            else if (!der) o = [80, pf ? 112 : 96];
            else if (!hayTerreno(rejilla, c - 1, f - 1)) o = [64, 32];   // esquinas interiores
            else if (!hayTerreno(rejilla, c + 1, f - 1)) o = [48, 32];
            else if (!hayTerreno(rejilla, c - 1, f + 1)) o = [64, 16];
            else if (!hayTerreno(rejilla, c + 1, f + 1)) o = [48, 16];
            else o = [pc ? 48 : 32, pf ? 112 : 96];        // relleno
            destino.drawImage(hojas.terreno, bx + o[0], by + o[1], 16, 16, c * tam, f * tam, 16, 16);
        }
    }
}

// Puentes: varios tramos seguidos si el río es ancho
function dibujarPuente(destino, p) {
    const ancho = mapa.sprites.puenteH[3] * p.escala;
    const largo = p.der - p.izq;
    const tramos = Math.max(1, Math.ceil((largo - 8) / (ancho - 8)));
    const paso = tramos > 1 ? (largo - ancho) / (tramos - 1) : 0;
    for (let i = 0; i < tramos; i++) {
        const x = tramos > 1 ? p.izq + ancho / 2 + paso * i : (p.izq + p.der) / 2;
        dibujarSprite(destino, "puenteH", x, p.base, p.escala);
    }
}

// El suelo no cambia: se dibuja una vez en un canvas del tamaño del mundo
// (hierba, río, caminos, detalles planos, telarañas y puentes)
function crearFondo() {
    fondoMapa = document.createElement("canvas");
    fondoMapa.width = mapa.ancho;
    fondoMapa.height = mapa.alto;
    const f = fondoMapa.getContext("2d");
    f.imageSmoothingEnabled = false;

    // Mapa generado: suelo y paredes por baldosas, después sus detalles
    if (mapa.generado) {
        // Estilo nuevo del Bosque Olvidado (fase C3.4); interruptor en mapa-generado.js
        if (ESTILO_NUEVO) { crearFondoNuevo(f); return; }
        dibujarBaldosasGeneradas(f);
        // Detalle plano: [sprite, x, y, escala, volteado, transparencia] (los tres últimos, opcionales)
        mapa.detalles.forEach(function(d) {
            f.globalAlpha = d[5] || 1;
            dibujarSprite(f, d[0], d[1], d[2], d[3] || 1, d[4] === 1);
            f.globalAlpha = 1;
        });
        mapa.telaranas.forEach(function(t) { dibujarSprite(f, "telarana", t.x, t.y + 28, 0.85); });
        dibujarLucesGeneradas(f);
        return;
    }

    // Hierba: tres variantes del relleno
    semilla = 7;
    for (let y = 0; y < mapa.alto; y += 32) {
        for (let x = 0; x < mapa.ancho; x += 32) {
            const v = Math.floor(aleatorio() * 3);
            f.drawImage(hojas.terreno, v * 32, 384, 32, 32, x, y, 32, 32);
        }
    }

    dibujarTerreno(f, mapa.suelo.agua, 96, 448);
    dibujarTerreno(f, mapa.suelo.camino, 96, 0);

    // Sombras suaves en la base de árboles y rocas: los apoyan en el suelo
    f.fillStyle = "rgba(6, 10, 18, 0.22)";
    mapa.objetos.forEach(function(o) {
        const s = mapa.sprites[o[0]];
        if (!esArbol(o[0]) && s[0] !== "rocas") return;
        // Los sprites LPC ya traen algo de sombra: esta es pequeña y solo los asienta
        const rx = Math.min(26, s[3] * o[3] * (esArbol(o[0]) ? 0.22 : 0.35));
        f.beginPath();
        f.ellipse(o[1] + 4, o[2] - 3, rx, rx * 0.32, 0, 0, Math.PI * 2);
        f.fill();
    });

    mapa.detalles.forEach(function(d) { dibujarSprite(f, d[0], d[1], d[2], 1); });
    mapa.telaranas.forEach(function(t) { dibujarSprite(f, "telarana", t.x, t.y + 28, 0.85); });
    mapa.puentes.forEach(function(p) { dibujarPuente(f, p); });
}

// Sombra del bosque: cuanto más lejos de las zonas de paso, más oscuro.
// Se calcula en un canvas pequeño (una celda = un píxel) y se estira:
// al estirarlo, el navegador suaviza los bordes.
let sombraBosque = null;
function crearSombraBosque() {
    const ancho = mapa.columnas, alto = mapa.filas;
    const distancia = [];
    const cola = [];
    for (let f = 0; f < alto; f++) {
        distancia.push(new Array(ancho).fill(-1));
        for (let c = 0; c < ancho; c++) {
            if (mapa.paso[f][c] === "1" || mapa.suelo.agua[f][c] === "1") { distancia[f][c] = 0; cola.push([c, f]); }
        }
    }
    for (let i = 0; i < cola.length; i++) {
        const p = cola[i];
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function(m) {
            const c = p[0] + m[0], f = p[1] + m[1];
            if (c >= 0 && c < ancho && f >= 0 && f < alto && distancia[f][c] < 0) {
                distancia[f][c] = distancia[p[1]][p[0]] + 1;
                cola.push([c, f]);
            }
        });
    }
    sombraBosque = document.createElement("canvas");
    sombraBosque.width = ancho;
    sombraBosque.height = alto;
    const g = sombraBosque.getContext("2d");
    const datos = g.createImageData(ancho, alto);
    for (let f = 0; f < alto; f++) for (let c = 0; c < ancho; c++) {
        const i = (f * ancho + c) * 4;
        datos.data[i] = 4; datos.data[i + 1] = 8; datos.data[i + 2] = 20;
        datos.data[i + 3] = Math.round(Math.min(1, Math.max(0, distancia[f][c] - 1) / 5) * 0.42 * 255);
    }
    g.putImageData(datos, 0, 0);
}

// Objetos que se ordenan junto a los jugadores (por su base).
// La cascada y la cueva van con ellos para quedar encima de las rocas.
let objetosOrdenados = [];
function prepararObjetos() {
    objetosOrdenados = mapa.objetos.slice();
    // Estilo nuevo: árboles, arbustos y rocas que visten las paredes (mismos para todos)
    if (mapa.generado && ESTILO_NUEVO && analisisNuevo) objetosOrdenados = objetosOrdenados.concat(objetosNuevos(analisisNuevo));
    if (mapa.cascada) objetosOrdenados.push(["cascada", mapa.cascada.x, mapa.cascada.y, 1]);
    if (mapa.cueva) objetosOrdenados.push(["entradaCueva", mapa.cueva.x, mapa.cueva.y, 1]);
    objetosOrdenados.sort(function(a, b) { return a[2] - b[2]; });
}

// ¿Se ve algo de este objeto con la cámara actual?
function objetoVisible(o, cx, cy) {
    const s = mapa.sprites[o[0]];
    const w = s[3] * o[3], h = s[4] * o[3];
    return o[1] + w / 2 > cx && o[1] - w / 2 < cx + anchoVista() && o[2] > cy && o[2] - h < cy + altoVista();
}

// Niebla por encima de todo (sus efectos llegarán en la fase 2).
// Cada zona son tres manchas azuladas que se mueven muy despacio.
function dibujarNiebla(tiempo) {
    mapa.niebla.forEach(function(n, i) {
        for (let k = 0; k < 3; k++) {
            const giro = tiempo / 9000 + i * 1.3 + k * 2.1;
            const x = n.x + Math.cos(giro) * n.radio * 0.25;
            const y = n.y + Math.sin(giro * 0.8) * n.radio * 0.15;
            const r = n.radio * (0.6 + k * 0.18);
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, "rgba(150, 170, 210, 0.14)");
            g.addColorStop(0.7, "rgba(150, 170, 210, 0.06)");
            g.addColorStop(1, "rgba(150, 170, 210, 0)");
            ctx.fillStyle = g;
            ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
    });
}

// Bordes de la pantalla algo más oscuros: la mirada va al centro
// y se mantiene el ambiente de noche sin oscurecer todo el bosque
let vineta = null;
function dibujarVineta() {
    if (!vineta) {
        vineta = ctx.createRadialGradient(VISTA_ANCHO / 2, VISTA_ALTO / 2, VISTA_ALTO * 0.45,
            VISTA_ANCHO / 2, VISTA_ALTO / 2, VISTA_ANCHO * 0.62);
        vineta.addColorStop(0, "rgba(5, 8, 22, 0)");
        vineta.addColorStop(1, "rgba(5, 8, 22, 0.45)");
    }
    ctx.fillStyle = vineta;
    ctx.fillRect(0, 0, VISTA_ANCHO, VISTA_ALTO);
}

// ¿Mi explorador está debajo de la copa de este árbol (por detrás)?
function tapaAlJugador(o, yo) {
    if (!yo || !esArbol(o[0]) || yo.y >= o[2]) return false;
    const s = mapa.sprites[o[0]];
    const w = s[3] * o[3], h = s[4] * o[3];
    return yo.x > o[1] - w * 0.4 && yo.x < o[1] + w * 0.4 && yo.y > o[2] - h * 0.95 && yo.y < o[2] - 10;
}


// ==========================================
// DIBUJO DE LOS JUGADORES
// ==========================================

// Explorador visto desde arriba. (x, y) es el centro de su círculo de
// colisión (radio 12): los pies quedan justo en la parte baja de ese círculo.
const FILA_DIRECCION = { arriba: 0, izquierda: 1, abajo: 2, derecha: 3 };
const PIXELES_POR_FOTOGRAMA = 12;  // cada 12 px recorridos avanza un fotograma
const ESCALA_EXPLORADOR = 1.5;     // solo el dibujo: la colisión sigue siendo un círculo de radio 12
const PIE_EN_FOTOGRAMA = 60;       // fila del fotograma LPC (64 px) donde apoyan los pies
const PIES = 10;                   // los pies quedan 10 px por debajo de (x, y)
const ALTO_EXPLORADOR = Math.round(52 * ESCALA_EXPLORADOR);  // de los pies a lo alto de la gorra

function dibujarExplorador(jugador) {
    const color = colorJugador(jugador.color);
    const hoja = hojasExplorador[jugador.color] || hojasExplorador[1];
    const x = Math.round(jugador.x), y = Math.round(jugador.y);

    // Sombra en el suelo
    ctx.fillStyle = "rgba(6, 10, 18, 0.35)";
    ctx.beginPath();
    ctx.ellipse(x, y + PIES, 15, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Aro de su color bajo los pies (el mío, más marcado)
    const esYo = jugador.id === socket.id;
    ctx.strokeStyle = color;
    ctx.lineWidth = esYo ? 3 : 2;
    ctx.globalAlpha = esYo ? 0.95 : 0.7;
    ctx.beginPath();
    ctx.ellipse(x, y + PIES, 20, 8, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Fotograma: parado = 0; andando = 1..8 según la distancia recorrida
    const fila = FILA_DIRECCION[jugador.direccion || "abajo"];
    const fotograma = jugador.andando ? 1 + Math.floor((jugador.recorrido || 0) / PIXELES_POR_FOTOGRAMA) % 8 : 0;
    const lado = 64 * ESCALA_EXPLORADOR;
    ctx.drawImage(hoja, fotograma * 64, fila * 64, 64, 64,
        x - lado / 2, y + PIES - PIE_EN_FOTOGRAMA * ESCALA_EXPLORADOR, lado, lado);
}

// Pequeña luciérnaga que revolotea junto al hombro del explorador.
// Siempre a un lado (nunca delante de la cara): unos jugadores la llevan a la
// derecha y otros a la izquierda.
function posicionLuciernaga(jugador, tiempo) {
    const fase = jugador.color * 1.7;
    const lado = jugador.color % 2 === 1 ? 1 : -1;
    return {
        x: jugador.x + lado * (22 + Math.sin(tiempo / 650 + fase) * 5),
        y: jugador.y + PIES - ALTO_EXPLORADOR * 0.75 + Math.sin(tiempo / 420 + fase) * 5
    };
}

// Después de la capa de noche: la luciérnaga acompañante (con su luz)
function dibujarLuciernagaAcompanante(jugador, tiempo) {
    const color = colorJugador(jugador.color);
    const luz = posicionLuciernaga(jugador, tiempo);

    // Luz suave de su color: se suma a lo que hay debajo e ilumina un poco al explorador
    ctx.globalCompositeOperation = "lighter";
    const halo = ctx.createRadialGradient(luz.x, luz.y, 1, luz.x, luz.y, 44);
    halo.addColorStop(0, color + "60");
    halo.addColorStop(0.35, color + "22");
    halo.addColorStop(1, color + "00");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(luz.x, luz.y, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";

    // Cuerpo de la luciérnaga: un punto brillante con centro claro
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(luz.x, luz.y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#FFF8DC";
    ctx.fillRect(Math.round(luz.x) - 1, Math.round(luz.y) - 1, 2, 2);
}

// Nombre encima de la cabeza y corona si va ganando. Se dibujan en píxeles
// de pantalla, así tienen el mismo tamaño con cualquier zoom.
function dibujarNombre(jugador, esLider) {
    const cabeza = aPantalla(jugador.x, jugador.y + PIES - ALTO_EXPLORADOR);
    const x = Math.round(cabeza.x), y = Math.round(cabeza.y) - 6;
    ctx.font = "700 14px Nunito, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(11, 16, 38, 0.85)";
    ctx.strokeText(jugador.nombre, x, y);
    ctx.fillStyle = "#F5F0E1";
    ctx.fillText(jugador.nombre, x, y);
    if (esLider) ctx.drawImage(imagenes.corona, x - 11, y - 38, 22, 22);
}


// ==========================================
// MOVIMIENTO QUE LLEGA DEL SERVIDOR
// ==========================================
// El servidor envía posiciones unas 20 veces por segundo. Para que se vea
// fluido, cada explorador se acerca poco a poco a la última posición recibida.
const SUAVIDAD_JUGADORES = 15;

function acercarJugadores(segundos) {
    const paso = 1 - Math.exp(-SUAVIDAD_JUGADORES * segundos);
    jugadoresJuego.forEach(function(j) {
        if (j.destinoX === undefined) return;
        const dx = j.destinoX - j.x, dy = j.destinoY - j.y;
        if (Math.hypot(dx, dy) > 120) {          // salto grande: se coloca directamente
            j.x = j.destinoX;
            j.y = j.destinoY;
            j.andando = false;
            return;
        }
        j.x += dx * paso;
        j.y += dy * paso;
        // Hacia dónde mira y si anda: se deduce del movimiento que llega del servidor
        const avance = Math.hypot(dx * paso, dy * paso);
        j.andando = Math.hypot(dx, dy) > 1.5;
        if (j.andando) {
            j.recorrido = (j.recorrido || 0) + avance;
            if (Math.abs(dx) > Math.abs(dy)) j.direccion = dx > 0 ? "derecha" : "izquierda";
            else j.direccion = dy > 0 ? "abajo" : "arriba";
        }
    });
}


// ==========================================
// LUCES RECOGIBLES Y TEXTOS DE PUNTOS
// ==========================================
const COLOR_LUZ_NORMAL = "255, 214, 107";   // dorada: 100 puntos
const COLOR_LUZ_ESPECIAL = "120, 200, 255"; // azul: 300 puntos

function dibujarLuzRecogible(luz, tiempo, cx, cy) {
    if (luz.x < cx - 40 || luz.x > cx + anchoVista() + 40 || luz.y < cy - 40 || luz.y > cy + altoVista() + 40) return;
    const color = luz.especial ? COLOR_LUZ_ESPECIAL : COLOR_LUZ_NORMAL;
    const radio = luz.especial ? 30 : 22;
    // Flota un poco arriba y abajo (cada luz a su ritmo)
    const y = luz.y - 6 + Math.sin(tiempo / 400 + luz.id) * 3;

    ctx.globalCompositeOperation = "lighter";
    const halo = ctx.createRadialGradient(luz.x, y, 0, luz.x, y, radio);
    halo.addColorStop(0, "rgba(" + color + ", 0.75)");
    halo.addColorStop(0.35, "rgba(" + color + ", 0.3)");
    halo.addColorStop(1, "rgba(" + color + ", 0)");
    ctx.fillStyle = halo;
    ctx.fillRect(luz.x - radio, y - radio, radio * 2, radio * 2);
    ctx.globalCompositeOperation = "source-over";

    ctx.fillStyle = luz.especial ? "#E4F5FF" : "#FFF3C4";
    ctx.beginPath();
    ctx.arc(luz.x, y, luz.especial ? 5 : 4, 0, Math.PI * 2);
    ctx.fill();
}

// ----- Cristales especiales (fase 4) -----
// La imagen del cristal (generada con IA) se tiñe del color de cada tipo
const TIPOS_CRISTAL = {
    dorado:  { color: "255, 200, 60",  nombre: t("dorado"),       texto: "+1.000", tamano: 34 },
    energia: { color: "110, 230, 140", nombre: t("de energía"),   texto: t("¡Destello listo!") },
    iman:    { color: "190, 130, 255", nombre: t("imán"),         texto: t("¡Imán!") },
    doble:   { color: "255, 120, 190", nombre: t("de puntos x2"), texto: t("¡Puntos x2!") }
};
const NOMBRES_EFECTO = { iman: t("Imán"), doble: t("Puntos x2") };
let cristal = null;            // el cristal que hay ahora en el mapa (o null)
const imagenCristal = new Image();
const cristalesTenidos = {};   // tipo -> canvas con la imagen ya teñida
imagenCristal.onload = function() {
    Object.keys(TIPOS_CRISTAL).forEach(function(tipo) {
        const c = document.createElement("canvas");
        c.width = imagenCristal.width;
        c.height = imagenCristal.height;
        const g = c.getContext("2d");
        g.drawImage(imagenCristal, 0, 0);
        g.globalCompositeOperation = "source-atop";     // solo pinta encima del cristal
        g.fillStyle = "rgba(" + TIPOS_CRISTAL[tipo].color + ", 0.6)";
        g.fillRect(0, 0, c.width, c.height);
        cristalesTenidos[tipo] = c;
    });
};
imagenCristal.src = "assets/img/ia/cristal-azul.png";

function dibujarCristal(tiempo, cx, cy) {
    const c = cristal;
    if (!c || !TIPOS_CRISTAL[c.tipo]) return;
    if (c.x < cx - 60 || c.x > cx + anchoVista() + 60 || c.y < cy - 60 || c.y > cy + altoVista() + 60) return;
    const color = TIPOS_CRISTAL[c.tipo].color;
    const y = c.y - 8 + Math.sin(tiempo / 300) * 3;
    const radio = 42 + Math.sin(tiempo / 200) * 4;   // late un poco

    ctx.globalCompositeOperation = "lighter";
    const halo = ctx.createRadialGradient(c.x, y, 0, c.x, y, radio);
    halo.addColorStop(0, "rgba(" + color + ", 0.8)");
    halo.addColorStop(0.4, "rgba(" + color + ", 0.3)");
    halo.addColorStop(1, "rgba(" + color + ", 0)");
    ctx.fillStyle = halo;
    ctx.fillRect(c.x - radio, y - radio, radio * 2, radio * 2);
    ctx.globalCompositeOperation = "source-over";

    const imagen = cristalesTenidos[c.tipo];
    if (imagen) {
        const alto = 34, ancho = Math.round(imagen.width * alto / imagen.height);
        ctx.drawImage(imagen, Math.round(c.x - ancho / 2), Math.round(y - alto + 10), ancho, alto);
    } else {
        ctx.fillStyle = "rgb(" + color + ")";
        ctx.beginPath();
        ctx.moveTo(c.x, y - 14); ctx.lineTo(c.x + 8, y); ctx.lineTo(c.x, y + 10); ctx.lineTo(c.x - 8, y);
        ctx.fill();
    }
}

// Aviso arriba: "¡Ha aparecido un cristal dorado!" durante 3 s
const avisoCristal = document.getElementById("avisoCristal");
let temporizadorAviso = null;
function mostrarAvisoCristal(texto) {
    avisoCristal.textContent = texto;
    avisoCristal.hidden = false;
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(function() { avisoCristal.hidden = true; }, 3000);
}

// Etiquetas de los efectos que tienes activos, con los segundos que quedan
const efectosActivos = document.getElementById("efectosActivos");
function mostrarEfectos(efectos) {
    const claves = efectos ? Object.keys(efectos).filter(function(n) { return NOMBRES_EFECTO[n]; }) : [];
    const texto = claves.map(function(n) { return n + Math.ceil(efectos[n] / 1000); }).join(",");
    if (efectosActivos.dataset.texto === texto) return;     // sin cambios: no se rehace
    efectosActivos.dataset.texto = texto;
    efectosActivos.innerHTML = "";
    claves.forEach(function(n) {
        const etiqueta = document.createElement("span");
        etiqueta.className = "efecto efecto-" + n;
        etiqueta.textContent = NOMBRES_EFECTO[n] + " " + Math.ceil(efectos[n] / 1000) + " s";
        efectosActivos.appendChild(etiqueta);
    });
}

function limpiarCristales() {
    cristal = null;
    mostrarEfectos(null);
    avisoCristal.hidden = true;
    clearTimeout(temporizadorAviso);
}

const DURACION_TEXTO = 1100; // ms

// Números grandes con punto de miles: 12400 -> "12.400"
function formatearPuntos(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function dibujarTextosPuntos(tiempo) {
    textosPuntos = textosPuntos.filter(function(t) { return tiempo - (t.inicio || tiempo) < DURACION_TEXTO; });
    ctx.textAlign = "center";
    ctx.lineWidth = 4;
    ctx.lineJoin = "round";
    textosPuntos.forEach(function(t) {
        if (!t.inicio) t.inicio = tiempo;   // empieza en el primer fotograma en que se dibuja
        const avance = (tiempo - t.inicio) / DURACION_TEXTO;
        // Aparece con un pequeño «salto»: crece rápido y vuelve a su tamaño
        const salto = avance < 0.15 ? 1 + (avance / 0.15) * 0.35 : (avance < 0.3 ? 1.35 - ((avance - 0.15) / 0.15) * 0.35 : 1);
        const tamano = Math.round((t.tamano || 24) * salto);
        ctx.font = "800 " + tamano + "px Nunito, sans-serif";
        const p = aPantalla(t.x, t.y - 20);           // en píxeles de pantalla
        const y = p.y - avance * 45;
        ctx.globalAlpha = avance < 0.6 ? 1 : 1 - (avance - 0.6) / 0.4;
        ctx.strokeStyle = "rgba(11, 16, 38, 0.85)";
        ctx.strokeText(t.texto, p.x, y);
        ctx.fillStyle = t.color || (t.especial ? "#9FDBFF" : "#FFD86B");
        ctx.fillText(t.texto, p.x, y);
    });
    ctx.globalAlpha = 1;
}


// ==========================================
// TECLADO
// ==========================================
// Solo se envía qué direcciones están pulsadas, y solo cuando cambian.
// Mientras hay alguna pulsada se repite cada medio segundo: si el servidor
// deja de recibirlo (pestaña colgada, conexión perdida), suelta las teclas.
const TECLAS = {
    arrowup: "arriba", w: "arriba",
    arrowdown: "abajo", s: "abajo",
    arrowleft: "izquierda", a: "izquierda",
    arrowright: "derecha", d: "derecha"
};
let teclas = { arriba: false, abajo: false, izquierda: false, derecha: false };
let partidaEnMarcha = false; // se puede jugar (no ha terminado ni hay aviso abierto)

function enviarTeclas() {
    socket.emit("teclas", teclas);
}

function soltarTeclas() {
    const habiaAlguna = teclas.arriba || teclas.abajo || teclas.izquierda || teclas.derecha;
    teclas = { arriba: false, abajo: false, izquierda: false, derecha: false };
    if (habiaAlguna) enviarTeclas();
}

function cambiarTecla(event, pulsada) {
    const direccion = TECLAS[event.key.toLowerCase()];
    if (!direccion || !juegoActivo) return;
    event.preventDefault();                         // que las flechas no muevan la página
    if (!partidaEnMarcha || !avisoSalir.hidden) return;
    if (teclas[direccion] === pulsada) return;      // sin cambios (tecla mantenida)
    teclas[direccion] = pulsada;
    enviarTeclas();
}

document.addEventListener("keydown", function(event) { cambiarTecla(event, true); });
document.addEventListener("keyup", function(event) { cambiarTecla(event, false); });

// Destello: Espacio (o Shift) una vez. El servidor decide si está cargado
// y a quién bloquea.
document.addEventListener("keydown", function(event) {
    if (event.key !== " " && event.key !== "Shift") return;
    if (!juegoActivo) return;
    event.preventDefault();                         // que Espacio no pulse botones ni mueva la página
    if (event.repeat || !partidaEnMarcha || !avisoSalir.hidden) return;
    socket.emit("destello");
});

// Cambiar de ventana o de pestaña: se sueltan todas las teclas
window.addEventListener("blur", soltarTeclas);
document.addEventListener("visibilitychange", function() {
    if (document.hidden) soltarTeclas();
});

// ----- Zoom: rueda del ratón, botones + / - y teclas + / - -----
// La rueda de un ratón da saltos de unos 100; la de un portátil, muchos
// pequeños. Se suman y se cambia un nivel cada 100.
let ruedaAcumulada = 0;
canvasMapa.addEventListener("wheel", function(event) {
    event.preventDefault();                 // que no se mueva la página
    ruedaAcumulada += event.deltaY;
    if (Math.abs(ruedaAcumulada) >= 100) {
        cambiarZoom(ruedaAcumulada < 0 ? 1 : -1);   // rueda hacia arriba: acercar
        ruedaAcumulada = 0;
    }
}, { passive: false });

btnAcercar.addEventListener("click", function() { cambiarZoom(1); });
btnAlejar.addEventListener("click", function() { cambiarZoom(-1); });

document.addEventListener("keydown", function(event) {
    if (!partidaEnMarcha || event.target.tagName === "INPUT") return;
    if (event.key === "+" || event.key === "=") cambiarZoom(1);
    if (event.key === "-" || event.key === "_") cambiarZoom(-1);
});

// Señal de vida mientras se mantiene alguna tecla pulsada
setInterval(function() {
    if (partidaEnMarcha && (teclas.arriba || teclas.abajo || teclas.izquierda || teclas.derecha)) {
        enviarTeclas();
    }
}, 500);


// ==========================================
// DIBUJAR UN FOTOGRAMA COMPLETO
// ==========================================
function dibujar(tiempo) {
    if (!juegoActivo) return;

    const segundos = ultimoTiempo === null ? 0 : Math.min(0.1, (tiempo - ultimoTiempo) / 1000);
    ultimoTiempo = tiempo;

    ctx.setTransform(1, 0, 0, 1, 0, 0);

    if (!imagenesListas && !window.Mundo3D) {
        ctx.fillStyle = "#0B1026";
        ctx.fillRect(0, 0, VISTA_ANCHO, VISTA_ALTO);
        requestAnimationFrame(dibujar);
        return;
    }

    acercarJugadores(segundos);
    moverZoom(segundos);
    moverCamara(segundos);

    // Versión 3D: el mundo lo dibuja mundo3d.js (Three.js)
    if (window.Mundo3D) {
        window.Mundo3D.dibujar(tiempo, segundos);
        subirPuntosMostrados();
        requestAnimationFrame(dibujar);
        return;
    }

    // Desplazamiento en píxeles enteros de pantalla: el pixel art no tiembla
    const desX = Math.round(camara.x * zoom), desY = Math.round(camara.y * zoom);
    const cx = desX / zoom, cy = desY / zoom;      // esquina de la vista en el mundo
    vistaDibujada.x = cx;
    vistaDibujada.y = cy;

    // Fondo oscuro (se ve solo si el mapa es más pequeño que la pantalla)
    ctx.fillStyle = "#0B1026";
    ctx.fillRect(0, 0, VISTA_ANCHO, VISTA_ALTO);

    // A partir de aquí se dibuja en coordenadas del mundo, con el zoom
    ctx.setTransform(zoom, 0, 0, zoom, -desX, -desY);

    // 1. Suelo: solo el trozo que se ve
    const sx = Math.max(0, Math.floor(cx)), sy = Math.max(0, Math.floor(cy));
    const sw = Math.min(mapa.ancho - sx, Math.ceil(anchoVista()) + 2);
    const sh = Math.min(mapa.alto - sy, Math.ceil(altoVista()) + 2);
    ctx.drawImage(fondoMapa, sx, sy, sw, sh, sx, sy, sw, sh);

    // 2. Objetos y jugadores ordenados por su base: así un jugador puede
    //    quedar delante o detrás de un árbol
    const jugadores = jugadoresJuego.slice().sort(function(a, b) { return a.y - b.y; });
    const yo = buscarYo();
    let j = 0;
    objetosOrdenados.forEach(function(o) {
        while (j < jugadores.length && jugadores[j].y <= o[2]) {
            dibujarExplorador(jugadores[j]);
            j++;
        }
        if (!objetoVisible(o, cx, cy)) return;
        // Si la copa me tapa, se vuelve semitransparente (solo en mi pantalla)
        if (tapaAlJugador(o, yo)) ctx.globalAlpha = 0.55;
        dibujarSprite(ctx, o[0], o[1], o[2], o[3], o[4] === 1);
        ctx.globalAlpha = 1;
    });
    while (j < jugadores.length) {
        dibujarExplorador(jugadores[j]);
        j++;
    }

    if (mapa.generado && ESTILO_NUEVO && capaLuzMapa) {
        // 3-4. Estilo nuevo: luz de cada zona, antorchas y cristales (solo el trozo que se ve)
        ctx.globalCompositeOperation = "multiply";
        ctx.drawImage(capaLuzMapa, sx, sy, sw, sh, sx, sy, sw, sh);
        ctx.globalCompositeOperation = "source-over";
    } else {
        // 3. Interior del bosque más oscuro (profundidad)
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(sombraBosque, 0, 0, mapa.ancho, mapa.alto);
        ctx.imageSmoothingEnabled = false;

        // 4. Noche: capa azul que oscurece todo por igual (más clara que antes)
        ctx.globalCompositeOperation = "multiply";
        ctx.fillStyle = "#7c88b8";
        ctx.fillRect(cx, cy, anchoVista(), altoVista());
        ctx.globalCompositeOperation = "source-over";
    }

    // 5. Luces recogibles y luciérnaga de cada explorador
    luces.forEach(function(l) { dibujarLuzRecogible(l, tiempo, cx, cy); });
    dibujarCristal(tiempo, cx, cy);
    dibujarDestellos(tiempo);
    jugadoresJuego.forEach(function(jug) { dibujarLuciernagaAcompanante(jug, tiempo); });

    // 6. Niebla
    dibujarNiebla(tiempo);

    // 7. Ya en píxeles de pantalla (no cambian con el zoom): bordes oscuros,
    //    nombres, corona del que va ganando y textos "+100" / "+300"
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    dibujarVineta();
    const lider = buscarLider();
    jugadoresJuego.forEach(function(jug) { dibujarNombre(jug, jug === lider); dibujarEstrellasBloqueo(jug, tiempo); });
    dibujarTextosPuntos(tiempo);
    subirPuntosMostrados();

    requestAnimationFrame(dibujar);
}


// ==========================================
// INTERFAZ (HUD)
// ==========================================
// «Tus puntos» sube de golpe en unos pocos fotogramas (100, 200, 300...)
function subirPuntosMostrados() {
    if (puntosMostrados >= puntosObjetivo) return;
    const falta = puntosObjetivo - puntosMostrados;
    puntosMostrados += Math.max(10, Math.ceil(falta * 0.18 / 10) * 10);
    if (puntosMostrados > puntosObjetivo) puntosMostrados = puntosObjetivo;
    misPuntos.textContent = formatearPuntos(puntosMostrados);
}

function actualizarHud() {
    tiempoJuego.textContent = formatearTiempo(tiempoRestante);
    // Últimos 30 segundos: el reloj se pone rojo y late (solo aspecto)
    tiempoJuego.parentElement.classList.toggle("urgente", tiempoRestante > 0 && tiempoRestante <= 30000);

    // El marcador solo se rehace si cambian los jugadores o los puntos
    const firma = jugadoresJuego.map(function(j) { return j.id + ":" + j.puntos; }).join("|");
    if (firma === firmaMarcador) return;
    firmaMarcador = firma;

    const yo = jugadoresJuego.find(function(j) { return j.id === socket.id; });
    const nuevos = yo ? yo.puntos : 0;
    if (nuevos > puntosObjetivo) {
        // Has ganado puntos: el número sube poco a poco y «salta»
        misPuntos.parentElement.classList.remove("subiendo");
        void misPuntos.offsetWidth;             // reinicia la animación
        misPuntos.parentElement.classList.add("subiendo");
    } else {
        puntosMostrados = nuevos;               // nueva partida o empate: sin animación
        misPuntos.textContent = formatearPuntos(nuevos);
    }
    puntosObjetivo = nuevos;

    // Marcador ordenado de más a menos puntos
    const ordenados = jugadoresJuego.slice().sort(function(a, b) {
        return b.puntos - a.puntos;
    });
    const lider = buscarLider();

    marcadorJuego.innerHTML = "";
    ordenados.forEach(function(j) {
        const li = document.createElement("li");
        if (j.id === socket.id) li.classList.add("soy-yo");

        const color = document.createElement("span");
        color.className = "marcador-color";
        color.style.backgroundColor = colorJugador(j.color);

        const nombre = document.createElement("span");
        nombre.className = "marcador-nombre";
        nombre.textContent = j.nombre; // textContent: el nombre no se interpreta como HTML

        const puntos = document.createElement("span");
        puntos.className = "marcador-puntos";
        puntos.textContent = formatearPuntos(j.puntos);

        li.appendChild(color);
        li.appendChild(nombre);

        if (lider && lider.id === j.id) {
            const corona = document.createElement("img");
            corona.src = RUTA_IMG + "corona.svg";
            corona.alt = t("Va ganando");
            corona.className = "marcador-corona";
            li.appendChild(corona);
        }

        li.appendChild(puntos);
        marcadorJuego.appendChild(li);
    });
}


// ==========================================
// EMPEZAR Y SALIR
// ==========================================
function mostrarJuego() {
    pantallaLobby.hidden = true;
    pantallaJuego.hidden = false;
    avisoSalir.hidden = true;
    finPartida.hidden = true;
    document.body.classList.add("jugando");

    textosPuntos = [];
    firmaMarcador = "";
    puntosMostrados = 0;
    puntosObjetivo = 0;
    misPuntos.textContent = "0";
    teclas = { arriba: false, abajo: false, izquierda: false, derecha: false };
    partidaEnMarcha = true;
    actualizarHud();

    imagenesListas = false;
    ultimoTiempo = null;
    ctx.imageSmoothingEnabled = false;   // pixel art nítido
    juegoActivo = true;
    requestAnimationFrame(dibujar);

    // Primero se cargan las hojas LPC y los exploradores; después se prepara el bosque y la cámara
    cargarHojas(function() {
        cargarExploradores(function() {
            crearFondo();
            crearSombraBosque();
            prepararObjetos();
            colocarCamara();
            imagenesListas = true;
        });
    });
}

function cerrarJuego() {
    soltarTeclas();
    Musica.detener();
    Crazy.partidaSale();
    partidaEnMarcha = false;
    juegoActivo = false;
    pantallaJuego.hidden = true;
    avisoSalir.hidden = true;
    finPartida.hidden = true;
    document.body.classList.remove("jugando");
}


// ==========================================
// MENSAJES DEL SERVIDOR
// ==========================================

// El anfitrión ha iniciado la partida: llega el mapa y los jugadores
socket.on("partidaIniciada", function(datos) {
    if (!datos) return;

    mapa = datos.mapa;
    jugadoresJuego = datos.jugadores;
    tiempoRestante = datos.duracion;
    luces = datos.luces || [];
    limpiarCristales();
    destellos = [];

    mostrarJuego();
    Crazy.partidaEmpieza();
    Musica.iniciar();
    Sonidos.tocar("inicio");
    ultimoTic = null;
});

// Últimos 10 segundos: un "tic" por segundo (uno solo aunque el estado llegue 20 veces)
let ultimoTic = null;
function sonarCuentaAtras(ms) {
    const segundos = Math.ceil(ms / 1000);
    if (segundos < 1 || segundos > 10 || segundos === ultimoTic) return;
    ultimoTic = segundos;
    Sonidos.tocar("tic");
}

// Estado de la partida (unas 20 veces por segundo): posiciones, puntos, luces y tiempo
// Barra del destello: solo la tuya. Se llena en 12 s; brilla cuando está lista.
// Si te han bloqueado, se pone roja y dice "¡Bloqueado!".
const hudEnergia = document.getElementById("hudEnergia");
const barraEnergia = document.getElementById("barraEnergia");
const textoDestello = document.getElementById("textoDestello");
function mostrarDestello(carga, bloqueado) {
    if (typeof carga !== "number") return;
    const porcentaje = Math.round(Math.max(0, Math.min(1, carga)) * 100);
    barraEnergia.style.width = porcentaje + "%";
    hudEnergia.setAttribute("aria-valuenow", porcentaje);
    hudEnergia.classList.toggle("lista", !bloqueado && porcentaje >= 100);
    hudEnergia.classList.toggle("agotada", bloqueado === true);
    textoDestello.textContent = t(bloqueado ? "¡Bloqueado!" : (porcentaje >= 100 ? "Destello (Espacio)" : "Destello"));
}

// Destellos que se están viendo (un anillo de luz que crece) y estrellas sobre los bloqueados
let destellos = [];
const DURACION_DESTELLO = 450;   // ms
function dibujarDestellos(tiempo) {
    destellos = destellos.filter(function(d) { return tiempo - (d.inicio || tiempo) < DURACION_DESTELLO; });
    destellos.forEach(function(d) {
        if (!d.inicio) d.inicio = tiempo;
        const avance = (tiempo - d.inicio) / DURACION_DESTELLO;
        const radio = 10 + avance * 50;
        ctx.globalCompositeOperation = "lighter";
        const halo = ctx.createRadialGradient(d.x, d.y, 0, d.x, d.y, radio);
        halo.addColorStop(0, "rgba(255, 250, 220, " + (0.8 * (1 - avance)) + ")");
        halo.addColorStop(1, "rgba(255, 250, 220, 0)");
        ctx.fillStyle = halo;
        ctx.fillRect(d.x - radio, d.y - radio, radio * 2, radio * 2);
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = "rgba(255, 245, 200, " + (1 - avance) + ")";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(d.x, d.y, radio, 0, Math.PI * 2);
        ctx.stroke();
    });
}
function dibujarEstrellasBloqueo(jugador, tiempo) {
    if (!jugador.bloqueado) return;
    const cabeza = aPantalla(jugador.x, jugador.y + PIES - ALTO_EXPLORADOR);
    for (let i = 0; i < 3; i++) {
        const a = tiempo / 250 + i * Math.PI * 2 / 3;
        const x = cabeza.x + Math.cos(a) * 14, y = cabeza.y + 4 + Math.sin(a) * 5;
        ctx.fillStyle = "#FFE58A";
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
    }
}

socket.on("estadoPartida", function(datos) {
    if (!juegoActivo || !datos) return;

    datos.jugadores.forEach(function(d) {
        const j = jugadoresJuego.find(function(j) { return j.id === d.id; });
        if (!j) return;
        j.destinoX = d.x;
        j.destinoY = d.y;
        j.puntos = d.puntos;
        j.bloqueado = d.bloqueado === true;
        if (d.id === socket.id) {
            mostrarDestello(d.destello, d.bloqueado);
            mostrarEfectos(d.efectos);
        }
    });
    luces = datos.luces;
    cristal = datos.cristal || null;
    tiempoRestante = datos.tiempo;
    Musica.actualizar(tiempoRestante);   // últimos 30 s: más intensa
    sonarCuentaAtras(tiempoRestante);
    actualizarHud();
});

// Alguien ha cogido una luz: "+100" o "+300" encima
socket.on("luzRecogida", function(datos) {
    if (!juegoActivo) return;
    textosPuntos.push({ x: datos.x, y: datos.y, texto: "+" + formatearPuntos(datos.puntos), especial: datos.especial, inicio: 0,
        color: datos.doble ? "#FF9ACB" : null, tamano: datos.especial || datos.doble ? 28 : 24 });
    // Solo suena la luz que coges tú (las de los demás se ven, pero no suenan)
    if (datos.idJugador === socket.id) Sonidos.tocar(datos.especial ? "especial" : "luz");
});

// Alguien ha lanzado un destello
socket.on("destello", function(datos) {
    if (!juegoActivo || !datos) return;
    destellos.push({ x: datos.x, y: datos.y, inicio: 0 });
    const afectados = datos.afectados || [];
    if (afectados.indexOf(socket.id) !== -1) {
        soltarTeclas();                    // te han bloqueado: te paras
        Sonidos.tocar("tic");
        const quien = jugadoresJuego.find(function(j) { return j.id === datos.idJugador; });
        if (quien) mostrarAvisoCristal(t("¡{nombre} te ha bloqueado!", { nombre: quien.nombre }));
    } else if (datos.idJugador === socket.id) {
        Sonidos.tocar("inicio");
        if (afectados.length > 0) mostrarAvisoCristal(afectados.length === 1 ? t("¡Has bloqueado a un rival!") : t("¡Has bloqueado a {n} rivales!", { n: afectados.length }));
    }
});

// Cristales: aparece uno, desaparece o alguien lo coge
socket.on("cristalAparecido", function(datos) {
    if (!juegoActivo || !datos || !TIPOS_CRISTAL[datos.tipo]) return;
    cristal = datos;
    mostrarAvisoCristal(t("¡Ha aparecido un cristal {tipo}!", { tipo: TIPOS_CRISTAL[datos.tipo].nombre }));
});
socket.on("cristalDesaparecido", function() {
    if (!juegoActivo) return;
    cristal = null;
});
socket.on("cristalRecogido", function(datos) {
    if (!juegoActivo || !datos || !TIPOS_CRISTAL[datos.tipo]) return;
    cristal = null;
    const tipo = TIPOS_CRISTAL[datos.tipo];
    textosPuntos.push({ x: datos.x, y: datos.y, texto: tipo.texto, inicio: 0, color: "rgb(" + tipo.color + ")", tamano: tipo.tamano || 22 });
    if (datos.idJugador === socket.id) {
        Sonidos.tocar("especial");
    } else {
        const quien = jugadoresJuego.find(function(j) { return j.id === datos.idJugador; });
        if (quien) mostrarAvisoCristal(t("{nombre} ha cogido el cristal {tipo}", { nombre: quien.nombre, tipo: tipo.nombre }));
    }
});

// Se acabó: ranking y ganador
socket.on("partidaTerminada", function(datos) {
    if (!juegoActivo || !datos) return;
    soltarTeclas();
    partidaEnMarcha = false;
    avisoSalir.hidden = true;
    limpiarCristales();            // se acaban todos los efectos
    tiempoRestante = datos.motivo === "tiempo" ? 0 : tiempoRestante;
    actualizarHud();
    Musica.terminar();
    const heGanado = datos.ganadores.indexOf(socket.id) !== -1;
    Sonidos.tocar(heGanado ? "victoria" : "derrota");
    // En CrazyGames puede salir un anuncio antes del podio (nunca durante la partida)
    Crazy.partidaTermina(heGanado, function() {
        if (juegoActivo) mostrarResultado(datos);
    });
});

// ----- Estadísticas del panel final -----
const TEXTOS_TITULOS = {
    cristales: t("Cazador de cristales"),
    explorador: t("Explorador incansable"),
    racha: t("En racha"),
    relampago: t("Relámpago")
};

// Una cifra con su nombre debajo: "19" / "luces"
function crearCifra(valor, nombre) {
    const caja = document.createElement("div");
    caja.className = "fin-cifra";
    const numero = document.createElement("strong");
    numero.textContent = valor;
    const texto = document.createElement("span");
    texto.textContent = nombre;
    caja.appendChild(numero);
    caja.appendChild(texto);
    return caja;
}

function mostrarTotales(totales) {
    const zona = document.getElementById("totalesFinPartida");
    zona.innerHTML = "";
    zona.hidden = !totales;
    if (!totales) return;
    zona.appendChild(crearCifra(totales.luces, t(totales.luces === 1 ? "luz" : "luces")));
    zona.appendChild(crearCifra(totales.especiales, t(totales.especiales === 1 ? "especial" : "especiales")));
    zona.appendChild(crearCifra(totales.metros + " m", t("recorridos")));
}

// Debajo del nombre: luces, distancia, mejor serie y el título si lo tiene
function anadirEstadisticas(li, jugador, titulos) {
    const e = jugador.estadisticas;
    if (!e) return;
    const fila = document.createElement("div");
    fila.className = "ranking-estadisticas";
    [
        t(e.normales === 1 ? "{n} normal" : "{n} normales", { n: e.normales }),
        t(e.especiales === 1 ? "{n} especial" : "{n} especiales", { n: e.especiales }),
        e.metros + " m",
        t("serie {n}", { n: e.mejorSerie }),
        t((e.cristales || 0) === 1 ? "{n} cristal" : "{n} cristales", { n: e.cristales || 0 }),
        t((e.bloqueos || 0) === 1 ? "{n} bloqueo" : "{n} bloqueos", { n: e.bloqueos || 0 })
    ].forEach(function(texto) {
        const dato = document.createElement("span");
        dato.textContent = texto;
        fila.appendChild(dato);
    });
    li.appendChild(fila);

    const titulo = titulos[jugador.id];
    if (titulo && TEXTOS_TITULOS[titulo]) {
        const insignia = document.createElement("span");
        insignia.className = "ranking-titulo titulo-" + titulo;
        insignia.textContent = TEXTOS_TITULOS[titulo] +
            (titulo === "relampago" && e.primeraLuz !== null ? t(": primera luz a los {s} s", { s: e.primeraLuz }) : "");
        li.appendChild(insignia);
    }
}

function mostrarResultado(datos) {
    const nombres = datos.ganadores.map(function(id) {
        const j = datos.ranking.find(function(r) { return r.id === id; });
        return j ? j.nombre : "";
    });
    const heGanado = datos.ganadores.indexOf(socket.id) !== -1;
    // "Ana, Bruno y Carla"
    const lista = nombres.length > 1 ? nombres.slice(0, -1).join(", ") + t(" y ") + nombres[nombres.length - 1] : nombres[0];

    if (datos.ganadores.length === 0) {
        tituloFinPartida.textContent = t("Sin ganador");
    } else if (datos.ganadores.length > 1) {
        tituloFinPartida.textContent = t("¡Empate!");
    } else if (heGanado) {
        tituloFinPartida.textContent = t("¡Has ganado!");
    } else {
        tituloFinPartida.textContent = t("Ha ganado {nombre}", { nombre: nombres[0] });
    }

    if (datos.motivo === "solo") {
        textoFinPartida.textContent = t("Los demás jugadores han abandonado la partida.");
    } else if (datos.ganadores.length === 0) {
        textoFinPartida.textContent = t("Nadie ha recogido ninguna luz.");
    } else if (datos.ganadores.length > 1) {
        textoFinPartida.textContent = t("Empatan {lista}.", { lista: lista });
    } else {
        textoFinPartida.textContent = t("Se acabó el tiempo.");
    }

    rankingFinal.innerHTML = "";
    datos.ranking.forEach(function(j, i) {
        const li = document.createElement("li");
        if (j.id === socket.id) li.classList.add("soy-yo");

        const puesto = document.createElement("span");
        puesto.className = "ranking-puesto";
        puesto.textContent = (i + 1) + ".";

        const color = document.createElement("span");
        color.className = "marcador-color";
        color.style.backgroundColor = colorJugador(j.color);

        const nombre = document.createElement("span");
        nombre.className = "marcador-nombre";
        nombre.textContent = j.nombre;

        const puntos = document.createElement("span");
        puntos.className = "marcador-puntos";
        puntos.textContent = t(j.puntos === 1 ? "{n} punto" : "{n} puntos", { n: formatearPuntos(j.puntos) });

        li.appendChild(puesto);
        li.appendChild(color);
        li.appendChild(nombre);
        li.appendChild(puntos);
        anadirEstadisticas(li, j, datos.titulos || {});
        rankingFinal.appendChild(li);
    });
    mostrarTotales(datos.totales);
    dibujarPodio(datos.ranking);
    finPartida.querySelector(".detalle-final").open = false;

    finPartida.hidden = false;
    btnVolverSala.focus();
}

// Podio del final: 2.º a la izquierda, 1.º en el centro y 3.º a la derecha,
// cada uno con su explorador y su color. Con empate comparten puesto.
function dibujarPodio(ranking) {
    const podio = document.getElementById("podioFinal");
    podio.innerHTML = "";
    const primeros = ranking.slice(0, 3);
    let puesto = 0;
    primeros.forEach(function(j, i) {
        if (i === 0 || j.puntos !== primeros[i - 1].puntos) puesto = i + 1;
        j.puestoPodio = puesto;
    });
    const orden = [primeros[1], primeros[0], primeros[2]].filter(Boolean);

    orden.forEach(function(j) {
        const columna = document.createElement("div");
        const esPrimero = j === primeros[0];
        columna.className = "podio-columna podio-" + (esPrimero ? "primero" : j === primeros[1] ? "segundo" : "tercero");
        if (j.id === socket.id) columna.classList.add("soy-yo");
        columna.style.setProperty("--color", colorJugador(j.color));

        const figura = document.createElement("div");
        figura.className = "podio-figura";
        if (j.puestoPodio === 1 && j.puntos > 0) {
            figura.innerHTML = '<span class="podio-corona">👑</span>' +
                '<svg class="podio-laurel" viewBox="0 0 120 100"><g fill="#F2C14E">' +
                '<path d="M28 92 C10 74 6 46 18 18" stroke="#F2C14E" stroke-width="3" fill="none"/>' +
                '<path d="M92 92 C110 74 114 46 102 18" stroke="#F2C14E" stroke-width="3" fill="none"/>' +
                '<ellipse cx="12" cy="30" rx="5" ry="10" transform="rotate(-20 12 30)"/><ellipse cx="8" cy="50" rx="5" ry="10" transform="rotate(-5 8 50)"/>' +
                '<ellipse cx="12" cy="70" rx="5" ry="10" transform="rotate(15 12 70)"/><ellipse cx="24" cy="86" rx="5" ry="10" transform="rotate(40 24 86)"/>' +
                '<ellipse cx="108" cy="30" rx="5" ry="10" transform="rotate(20 108 30)"/><ellipse cx="112" cy="50" rx="5" ry="10" transform="rotate(5 112 50)"/>' +
                '<ellipse cx="108" cy="70" rx="5" ry="10" transform="rotate(-15 108 70)"/><ellipse cx="96" cy="86" rx="5" ry="10" transform="rotate(-40 96 86)"/>' +
                '</g></svg>';
        }
        if (typeof window.LumiExplorador === "function") {
            figura.appendChild(window.LumiExplorador(j.color, esPrimero ? 112 : 88));
        }

        const bloque = document.createElement("div");
        bloque.className = "podio-bloque";
        const medalla = document.createElement("span");
        medalla.className = "podio-medalla medalla-" + j.puestoPodio;
        medalla.textContent = j.puestoPodio;
        const nombre = document.createElement("span");
        nombre.className = "podio-nombre";
        nombre.textContent = j.nombre;
        const puntos = document.createElement("span");
        puntos.className = "podio-puntos";
        puntos.textContent = "⭐ " + formatearPuntos(j.puntos) + " pts";
        bloque.appendChild(medalla);
        bloque.appendChild(nombre);
        bloque.appendChild(puntos);

        columna.appendChild(figura);
        columna.appendChild(bloque);
        podio.appendChild(columna);
    });

    // Versión 3D: los exploradores se ven encima, en un podio 3D (mundo3d.js)
    podio.classList.remove("podio-con-3d");
    if (window.Mundo3D && window.Mundo3D.podio && window.Mundo3D.podio(primeros, podio)) {
        podio.classList.add("podio-con-3d");
    }
}


// Alguien ha abandonado: lo quitamos del mapa y del marcador
socket.on("salaActualizada", function(datos) {
    if (!juegoActivo) return;

    jugadoresJuego = jugadoresJuego.filter(function(j) {
        return datos.jugadores.some(function(d) { return d.id === j.id; });
    });
    actualizarHud();
});


// ==========================================
// BOTONES
// ==========================================

// Botón de salir: pregunta antes (la partida sigue para los demás)
btnSalirJuego.addEventListener("click", function() {
    if (!finPartida.hidden) return;   // ya terminó: se usa «Volver a la sala»
    soltarTeclas();
    avisoSalir.hidden = false;
    btnSeguirJugando.focus();
});

btnSeguirJugando.addEventListener("click", function() {
    avisoSalir.hidden = true;
    btnSalirJuego.focus();
});

// Al terminar: salir de la sala y volver a la pantalla de inicio
document.getElementById("btnVolverInicio").addEventListener("click", function() {
    socket.emit("salirSala");
    cerrarJuego();
    pantallaInicio.hidden = false;   // navegacion.js
    nombreJugador.focus();
});

// Al terminar: volver a la sala de espera (el lobby ya está actualizado)
btnVolverSala.addEventListener("click", function() {
    cerrarJuego();
    mostrarLobby();   // lobby.js
});

btnAbandonar.addEventListener("click", function() {
    socket.emit("salirSala");
    cerrarJuego();

    pantallaOpciones.hidden = false;
    tituloOpciones.focus();
});

// Escape cierra el aviso
document.addEventListener("keydown", function(event) {
    if (event.key === "Escape" && !avisoSalir.hidden) {
        btnSeguirJugando.click();
    }
});
