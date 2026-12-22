// ==========================================
// BOTS (servidor)
// ==========================================
// Un bot es un jugador más de la partida, pero sin navegador:
// el servidor decide sus teclas en cada vuelta del bucle.
// Busca la luz (o el cristal) más cercana andando y va hacia ella.
// Cada bot «reserva» su luz: los demás buscan otra, así no van en grupo.
// Para que jueguen como una persona y no como una máquina:
// - solo ven las luces cercanas (VISION); si no ven ninguna, exploran al azar;
// - tardan un poco en reaccionar y a veces se paran a «pensar»;
// - de vez en cuando eligen una luz que no es la más cercana.
// A veces lanza el destello si tiene un rival muy cerca.

const colisiones = require("./colisiones");

const NOMBRES_BOTS = ["Luna", "Brisa", "Nube", "Chispa", "Musgo", "Rayo", "Pino", "Estrella"];
// Cada nivel cambia lo bien que juegan:
//   vision: px que ven a su alrededor; recalcular: ms entre decisiones (mín, máx);
//   duda: probabilidad de pararse a «pensar»; despiste: de ir a una luz que no es la mejor;
//   velocidad: respecto a una persona; destello: ganas de usarlo con un rival cerca.
const NIVELES = {
    facil:   { vision: 110, recalcular: [900, 1500], duda: 0.25, despiste: 0.45, velocidad: 0.75, destello: 0.15 },
    normal:  { vision: 230, recalcular: [550, 1000], duda: 0.1,  despiste: 0.2,  velocidad: 1,    destello: 0.5 },
    dificil: { vision: 420, recalcular: [300, 600],  duda: 0.03, despiste: 0.05, velocidad: 1,    destello: 0.9 }
};
function nivelDe(bot) { return NIVELES[bot.nivel] || NIVELES.normal; }
function velocidadDe(bot) { return nivelDe(bot).velocidad; }
const LLEGADO = 4;               // px: ya está en el centro de la casilla
const DUDA_MIN = 300;            // ms parado de vez en cuando (para que no sea perfecto)
const DUDA_MAX = 900;

const RADIO_DESTELLO_BOT = 40;   // px: un poco menos que el radio real

// Nombre para un bot nuevo que no repita los que ya hay en la sala
function nombreParaBot(nombresUsados) {
    const libres = NOMBRES_BOTS.filter(function(n) { return nombresUsados.indexOf(n + " (bot)") === -1; });
    const lista = libres.length > 0 ? libres : NOMBRES_BOTS;
    return lista[Math.floor(Math.random() * lista.length)] + " (bot)";
}

// Casillas en las que cabe un jugador entero (se calcula una vez por partida)
function prepararRejilla(mapa) {
    const libre = [];
    for (let f = 0; f < mapa.filas; f++) {
        const fila = new Array(mapa.columnas);
        for (let c = 0; c < mapa.columnas; c++) {
            fila[c] = colisiones.puedeEstar(mapa, (c + 0.5) * mapa.celda, (f + 0.5) * mapa.celda);
        }
        libre.push(fila);
    }
    return libre;
}

// Búsqueda en anchura desde la casilla del bot hasta la casilla objetivo
// más cercana. Devuelve la lista de casillas del camino (sin la primera).
function buscarCamino(mapa, libre, desde, objetivos) {
    const ancho = mapa.columnas;
    const c0 = Math.floor(desde.x / mapa.celda), f0 = Math.floor(desde.y / mapa.celda);
    if (!libre[f0] || !libre[f0][c0]) return null;

    const meta = new Set();
    objetivos.forEach(function(o) {
        const c = Math.floor(o.x / mapa.celda), f = Math.floor(o.y / mapa.celda);
        if (libre[f] && libre[f][c]) meta.add(f * ancho + c);
    });
    if (meta.size === 0) return null;

    const anterior = new Int32Array(mapa.filas * ancho).fill(-1);
    const inicio = f0 * ancho + c0;
    anterior[inicio] = inicio;
    const cola = [inicio];
    for (let i = 0; i < cola.length; i++) {
        const k = cola[i];
        if (meta.has(k)) {
            const camino = [];
            for (let p = k; p !== inicio; p = anterior[p]) camino.push(p);
            camino.reverse();
            return camino.map(function(p) { return { c: p % ancho, f: Math.floor(p / ancho) }; });
        }
        const f = Math.floor(k / ancho), c = k % ancho;
        const vecinos = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (let v = 0; v < 4; v++) {
            const nf = f + vecinos[v][0], nc = c + vecinos[v][1];
            if (nf < 0 || nc < 0 || nf >= mapa.filas || nc >= ancho || !libre[nf][nc]) continue;
            const nk = nf * ancho + nc;
            if (anterior[nk] !== -1) continue;
            anterior[nk] = k;
            cola.push(nk);
        }
    }
    return null;
}

// Un punto libre al azar a media distancia del bot (para explorar)
function sitioAlAzar(mapa, libre, bot) {
    for (let intento = 0; intento < 30; intento++) {
        const a = Math.random() * Math.PI * 2, d = 150 + Math.random() * 350;
        const x = bot.x + Math.cos(a) * d, y = bot.y + Math.sin(a) * d;
        const c = Math.floor(x / mapa.celda), f = Math.floor(y / mapa.celda);
        if (libre[f] && libre[f][c]) return { x: x, y: y };
    }
    return null;
}

// Decide las teclas de todos los bots. Se llama en cada vuelta del bucle.
// lanzarDestello(idBot) lo pone juego.js.
function moverBots(juego, ahora, lanzarDestello) {
    const bots = juego.jugadores.filter(function(j) { return j.bot; });
    if (bots.length === 0) return;
    if (!juego.rejillaBots) juego.rejillaBots = prepararRejilla(juego.mapa);
    if (!juego.cerebros) juego.cerebros = {};

    const mapa = juego.mapa;
    bots.forEach(function(bot) {
        const nivel = nivelDe(bot);
        let cerebro = juego.cerebros[bot.id];
        if (!cerebro) {
            // Cada bot empieza a pensar en un momento distinto
            cerebro = juego.cerebros[bot.id] = { camino: [], proxima: ahora + Math.random() * nivel.recalcular[1], dudaHasta: 0, meta: -1, paseo: null };
        }

        // Destello: si hay un rival muy cerca y lo tiene cargado
        const d = juego.destello[bot.id];
        if (d && ahora >= d.listo && Math.random() < nivel.destello / 30) {
            const cerca = juego.jugadores.some(function(r) {
                return r.id !== bot.id && Math.hypot(r.x - bot.x, r.y - bot.y) < RADIO_DESTELLO_BOT;
            });
            if (cerca) lanzarDestello(bot.id);
        }

        // Nuevo camino cada poco (las luces cambian de sitio)
        if (ahora >= cerebro.proxima) {
            cerebro.proxima = ahora + nivel.recalcular[0] + Math.random() * (nivel.recalcular[1] - nivel.recalcular[0]);
            if (Math.random() < nivel.duda) {
                cerebro.dudaHasta = ahora + DUDA_MIN + Math.random() * (DUDA_MAX - DUDA_MIN);
            }
            const todasLasLuces = juego.luces.slice();
            if (juego.cristal) todasLasLuces.push(juego.cristal);
            // Solo cuenta lo que el bot «ve»
            const todos = todasLasLuces.filter(function(o) { return Math.hypot(o.x - bot.x, o.y - bot.y) < nivel.vision; });
            // Fuera las luces que ya ha reservado otro bot (si queda alguna libre)
            const reservadas = new Set();
            bots.forEach(function(otro) {
                const c = juego.cerebros[otro.id];
                if (otro !== bot && c && c.meta >= 0) reservadas.add(c.meta);
            });
            let libres = todos.filter(function(o) {
                return !reservadas.has(Math.floor(o.y / mapa.celda) * mapa.columnas + Math.floor(o.x / mapa.celda));
            });
            if (libres.length === 0) libres = todos;
            // Despiste: elige una luz al azar de las que ve
            if (libres.length > 1 && Math.random() < nivel.despiste) {
                libres = [libres[Math.floor(Math.random() * libres.length)]];
            }
            if (libres.length > 0) {
                cerebro.paseo = null;
                cerebro.camino = buscarCamino(mapa, juego.rejillaBots, bot, libres) || [];
            } else {
                // No ve ninguna luz: pasea hacia un sitio al azar hasta llegar o ver una
                if (!cerebro.paseo || cerebro.camino.length === 0) cerebro.paseo = sitioAlAzar(mapa, juego.rejillaBots, bot);
                cerebro.camino = cerebro.paseo ? buscarCamino(mapa, juego.rejillaBots, bot, [cerebro.paseo]) || [] : [];
                if (cerebro.camino.length === 0) cerebro.paseo = null;
            }
            const ultima = cerebro.camino[cerebro.camino.length - 1];
            cerebro.meta = ultima ? ultima.f * mapa.columnas + ultima.c : -1;
        }

        const teclas = { arriba: false, abajo: false, izquierda: false, derecha: false, hora: ahora };
        juego.teclas[bot.id] = teclas;
        if (ahora < cerebro.dudaHasta) return;

        // Va al centro de la siguiente casilla del camino
        while (cerebro.camino.length > 0) {
            const sig = cerebro.camino[0];
            const x = (sig.c + 0.5) * mapa.celda, y = (sig.f + 0.5) * mapa.celda;
            if (Math.abs(x - bot.x) <= LLEGADO && Math.abs(y - bot.y) <= LLEGADO) {
                cerebro.camino.shift();
                continue;
            }
            teclas.derecha = x - bot.x > LLEGADO;
            teclas.izquierda = bot.x - x > LLEGADO;
            teclas.abajo = y - bot.y > LLEGADO;
            teclas.arriba = bot.y - y > LLEGADO;
            break;
        }
    });
}

module.exports = {
    nombreParaBot: nombreParaBot,
    velocidadDe: velocidadDe,
    moverBots: moverBots
};
