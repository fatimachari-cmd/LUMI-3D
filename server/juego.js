// ==========================================
// LÓGICA DE LA PARTIDA (servidor)
// ==========================================
// El servidor manda: mueve a los jugadores, comprueba las colisiones,
// reparte las luces, suma los puntos y lleva el tiempo.
// Los navegadores solo envían qué teclas tienen pulsadas y dibujan
// lo que el servidor les cuenta.

const MAPA_FIJO = require("./mapa");          // reserva si no se pudiera generar un mapa
const colisiones = require("./colisiones");
const generador = require("./generador");
const mapaPartida = require("./mapa-partida");
const bots = require("./bots");

// ----- Ajustes de la partida -----
const DURACION_REAL = 3 * 60 * 1000;          // 3 minutos
// Modo de prueba: arrancar con  LUMI_DURACION=30  (segundos) cambia solo
// la duración de esa ejecución del servidor. Sin la variable, 3 minutos.
const DURACION_PARTIDA = Number(process.env.LUMI_DURACION) > 0
    ? Number(process.env.LUMI_DURACION) * 1000
    : DURACION_REAL;

const VELOCIDAD = 180;              // píxeles por segundo (igual en todas las direcciones)
// La velocidad de los bots depende de su nivel (bots.js)
const PASOS_POR_SEGUNDO = 30;       // vueltas del bucle de la partida
const ENVIOS_POR_SEGUNDO = 20;      // veces por segundo que se envía el estado
const LUCES_A_LA_VEZ = 8;
const ESPECIALES_A_LA_VEZ = 2;      // como mucho
const ESPERA_NUEVA_LUZ = 2000;      // ms hasta que aparece otra luz
const DISTANCIA_RECOGER = 24;       // px entre el jugador y la luz
const PUNTOS_NORMAL = 100;
const PUNTOS_ESPECIAL = 300;
const TECLAS_CADUCAN = 2000;        // ms sin noticias del navegador: se sueltan sus teclas
const PX_POR_METRO = 32;            // una casilla del mapa = 1 metro (para las estadísticas)
const SERIE_MAXIMA_ESPERA = 10000;  // ms: luces cogidas con menos de 10 s entre ellas forman una serie
// ----- Destello que bloquea (sustituye a correr) -----
const DESTELLO_RECARGA = 12000;     // ms hasta poder lanzar otro destello
const DESTELLO_RADIO = 48;          // px: 3 casillas alrededor del que lo lanza
const BLOQUEO_DURA = 1500;          // ms que el rival se queda sin poder moverse
const INMUNE_TRAS_BLOQUEO = 3000;   // ms después del bloqueo en los que no se le puede volver a bloquear
const PASO_MAXIMO = 8;              // px: los movimientos largos se hacen en pasos pequeños (no atravesar muros)
// ----- Cristales especiales (fase 4) -----
const CRISTAL_PRIMERO = 15000;          // ms desde el inicio hasta el primer cristal
const CRISTAL_ESPERA_MIN = 20000;       // ms entre un cristal y el siguiente (20 a 25 s)
const CRISTAL_ESPERA_MAX = 25000;
const CRISTAL_DURA = 15000;             // ms que espera un cristal antes de desaparecer
const CRISTAL_DISTANCIA_MINIMA = 12;    // casillas andando desde el jugador más cercano
const PUNTOS_DORADO = 1000;
const EFECTO_IMAN = 6000;               // ms recogiendo luces desde más lejos
const EFECTO_DOBLE = 8000;              // ms con los puntos de las luces dobles
const RADIO_IMAN = DISTANCIA_RECOGER * 3;
// Probabilidad de cada tipo (el dorado sale un poco más)
const TIPOS_CRISTAL = [
    { tipo: "dorado", peso: 4 },
    { tipo: "energia", peso: 3 },
    { tipo: "iman", peso: 3 },
    { tipo: "doble", peso: 3 }
];


// ----- Puntos donde pueden aparecer luces -----
// Cada partida tiene su mapa, así que los puntos se preparan para ese mapa.
// Solo se usan posiciones accesibles: donde cabe un jugador y a las que se
// llega andando desde las salidas. Si un punto del mapa queda un poco
// dentro de un obstáculo, se mueve a la celda accesible más cercana
// (si está a menos de 32 px); si no, se descarta.
function prepararPuntosLuz(MAPA) {
    const alcanzables = colisiones.celdasAlcanzables(MAPA);
    const puntos = [];

    MAPA.puntosLuz.forEach(function(p) {
        if (colisiones.puntoAccesible(MAPA, alcanzables, p.x, p.y)) {
            puntos.push({ x: p.x, y: p.y, especial: p.especial });
            return;
        }
        const cercano = celdaAccesibleCercana(MAPA, alcanzables, p.x, p.y, 32);
        if (cercano) {
            puntos.push({ x: cercano.x, y: cercano.y, especial: p.especial });
        } else {
            console.log("Punto de luz descartado (no accesible):", p.x, p.y);
        }
    });
    return puntos;
}

function celdaAccesibleCercana(MAPA, alcanzables, x, y, maximo) {
    let mejor = null;
    const celda = MAPA.celda;
    for (let f = 0; f < MAPA.filas; f++) {
        for (let c = 0; c < MAPA.columnas; c++) {
            if (!alcanzables[f][c]) continue;
            const cx = (c + 0.5) * celda, cy = (f + 0.5) * celda;
            const d = Math.hypot(cx - x, cy - y);
            if (d <= maximo && (!mejor || d < mejor.d)) mejor = { x: cx, y: cy, d: d };
        }
    }
    return mejor;
}


// ==========================================
// PREPARAR Y EMPEZAR
// ==========================================

// Prepara la partida de una sala y devuelve los datos que se envían a todos
function crearPartida(sala) {
    // Mapa nuevo para esta partida (o el fijo si algo fallara)
    const mapa = mapaDeLaPartida(sala);

    const jugadores = sala.jugadores.map(function(j, i) {
        return {
            id: j.id,
            nombre: j.nombre,
            bot: j.bot === true,   // los bots los mueve el servidor (bots.js)
            nivel: j.bot ? (j.nivel || "normal") : undefined,
            color: i + 1,          // 1 a 4 -> --color-j1 ... --color-j4
            x: mapa.salidas[i].x,
            y: mapa.salidas[i].y,
            puntos: 0
        };
    });

    sala.juego = {
        mapa: mapa,
        puntosLuz: prepararPuntosLuz(mapa),
        jugadores: jugadores,
        duracion: DURACION_PARTIDA,
        teclas: {},              // id -> { arriba, abajo, izquierda, derecha, hora }
        luces: [],               // luces activas: { id, x, y, especial }
        pendientes: [],          // horas a las que debe aparecer una luz nueva
        contadorLuces: 0,
        fin: 0,
        bucle: null,
        terminada: false,
        inicio: 0,
        // Estadísticas de cada jugador (solo se envían al final de la partida)
        estadisticas: {},        // id -> { normales, especiales, distancia, serie, mejorSerie, ultimaLuz, primeraLuz }
        destello: {},            // id -> { listo, bloqueadoHasta, inmuneHasta } (horas en ms)
        // Cristales: como mucho uno a la vez
        cristal: null,           // { id, tipo, x, y, hasta }
        proximoCristal: 0,       // hora a la que aparece el siguiente
        ultimoTipoCristal: null, // el mismo tipo no sale dos veces seguidas
        contadorCristales: 0,
        efectos: {},             // id -> { iman, doble }: hora a la que se acaba cada uno
        alcanzables: null        // casillas a las que se llega andando (para colocar los cristales)
    };
    jugadores.forEach(function(j) {
        sala.juego.estadisticas[j.id] = {
            normales: 0, especiales: 0, distancia: 0,
            serie: 0, mejorSerie: 0, ultimaLuz: 0, primeraLuz: null,
            cristales: 0
        };
        sala.juego.destello[j.id] = { listo: 0, bloqueadoHasta: 0, inmuneHasta: 0 };
        sala.juego.efectos[j.id] = { iman: 0, doble: 0 };
    });

    for (let i = 0; i < LUCES_A_LA_VEZ; i++) ponerLuz(sala.juego);

    return {
        mapa: mapa,
        duracion: DURACION_PARTIDA,
        jugadores: jugadores,
        luces: sala.juego.luces
    };
}

// Cada partida genera un mapa nuevo con una semilla nueva. El mismo mapa
// se usa aquí para jugar y se envía a todos los jugadores de la sala en el
// mismo mensaje, así que todos ven y juegan exactamente el mismo mapa.
// Si fallara, la partida se juega en el mapa fijo de antes.
function mapaDeLaPartida(sala) {
    try {
        let semilla = generador.nuevaSemilla(sala.ultimaSemilla);
        let mapa = generador.generarMapa(semilla);
        // Si saliera el mismo mapa que en la partida anterior de la sala, otro
        while (mapa && mapa.huella === sala.ultimaHuella) {
            semilla = generador.nuevaSemilla(semilla);
            mapa = generador.generarMapa(semilla);
        }
        if (!mapa) throw new Error("ningún mapa válido");
        sala.ultimaSemilla = semilla;
        sala.ultimaHuella = mapa.huella;
        console.log("Sala " + sala.id + ": mapa generado con la semilla " + semilla +
            " (huella " + mapa.huella + ", " + mapa.msGeneracion + " ms)");
        return mapaPartida.prepararMapa(mapa);
    } catch (error) {
        console.log("No se pudo generar el mapa, se usa el fijo:", error.message);
        return MAPA_FIJO;
    }
}

// Pone en marcha el bucle de la partida.
// io: para enviar mensajes a la sala.
// alTerminar(sala): lo llama cuando la partida acaba (index.js devuelve la sala al lobby).
function empezarPartida(sala, io, alTerminar) {
    const juego = sala.juego;
    if (!juego) return;

    juego.inicio = Date.now();
    juego.fin = juego.inicio + DURACION_PARTIDA;
    juego.proximoCristal = juego.inicio + CRISTAL_PRIMERO;
    juego.alTerminar = alTerminar;
    juego.io = io;

    let ultimoEnvio = 0;
    let ultimoPaso = Date.now();

    juego.bucle = setInterval(function() {
        const ahora = Date.now();
        const segundos = Math.min(0.1, (ahora - ultimoPaso) / 1000);
        ultimoPaso = ahora;

        bots.moverBots(juego, ahora, function(idBot) { lanzarDestello(sala, idBot); });
        moverJugadores(juego, segundos, ahora);
        recogerLuces(sala);
        reponerLuces(juego, ahora);
        actualizarCristal(sala, ahora);

        if (ahora - ultimoEnvio >= 1000 / ENVIOS_POR_SEGUNDO) {
            ultimoEnvio = ahora;
            io.to(sala.id).emit("estadoPartida", estadoParaEnviar(juego, ahora));
        }

        if (ahora >= juego.fin) terminarPartida(sala, "tiempo");
    }, 1000 / PASOS_POR_SEGUNDO);
}


// ==========================================
// MOVIMIENTO
// ==========================================

// Guarda las teclas que envía un navegador (solo 4 valores verdadero/falso)
function cambiarTeclas(sala, idJugador, teclas) {
    const juego = sala.juego;
    if (!juego || juego.terminada || !teclas) return;
    if (!juego.jugadores.some(function(j) { return j.id === idJugador; })) return;

    juego.teclas[idJugador] = {
        arriba: teclas.arriba === true,
        abajo: teclas.abajo === true,
        izquierda: teclas.izquierda === true,
        derecha: teclas.derecha === true,
        hora: Date.now()
    };
}

function moverJugadores(juego, segundos, ahora) {
    juego.jugadores.forEach(function(j) {
        let t = juego.teclas[j.id];

        // Si el navegador lleva un rato sin dar señales, soltamos sus teclas
        if (t && ahora - t.hora > TECLAS_CADUCAN) {
            delete juego.teclas[j.id];
            t = null;
        }

        let dx = t ? (t.derecha ? 1 : 0) - (t.izquierda ? 1 : 0) : 0;
        let dy = t ? (t.abajo ? 1 : 0) - (t.arriba ? 1 : 0) : 0;
        if (dx === 0 && dy === 0) return;

        // Bloqueado por el destello de un rival: no se mueve
        const d = juego.destello[j.id];
        if (d && ahora < d.bloqueadoHasta) return;

        // Dirección de largo 1: en diagonal se va igual de rápido que en recto
        // Los bots van un poco más lentos, para que una persona pueda ganarles
        const velocidad = j.bot ? VELOCIDAD * bots.velocidadDe(j) : VELOCIDAD;
        const largo = Math.hypot(dx, dy);
        dx = dx / largo * velocidad * segundos;
        dy = dy / largo * velocidad * segundos;

        // En pasos de como mucho PASO_MAXIMO px: aunque el servidor vaya con
        // retraso, nadie salta por encima de un muro fino
        const antesX = j.x, antesY = j.y;
        const pasos = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / PASO_MAXIMO));
        for (let p = 0; p < pasos; p++) colisiones.mover(juego.mapa, j, dx / pasos, dy / pasos);
        // Distancia de verdad (después de las colisiones: andar contra un muro no cuenta)
        const est = juego.estadisticas[j.id];
        if (est) est.distancia += Math.hypot(j.x - antesX, j.y - antesY);
    });
}


// ==========================================
// LUCES Y PUNTOS
// ==========================================

// Elige un punto libre (sin luz y sin nadie encima) y pone una luz
function ponerLuz(juego) {
    const especialesActivas = juego.luces.filter(function(l) { return l.especial; }).length;
    const libres = juego.puntosLuz.filter(function(p) {
        if (p.especial && especialesActivas >= ESPECIALES_A_LA_VEZ) return false;
        const ocupado = juego.luces.some(function(l) { return l.x === p.x && l.y === p.y; });
        const alguienEncima = juego.jugadores.some(function(j) {
            return Math.hypot(j.x - p.x, j.y - p.y) < DISTANCIA_RECOGER * 3;
        });
        return !ocupado && !alguienEncima;
    });
    if (libres.length === 0) return false;

    const p = libres[Math.floor(Math.random() * libres.length)];
    juego.contadorLuces++;
    juego.luces.push({ id: juego.contadorLuces, x: p.x, y: p.y, especial: p.especial });
    return true;
}

// Si un jugador toca una luz, se la queda. Como el bucle es uno solo,
// dos jugadores nunca pueden coger la misma luz.
function recogerLuces(sala) {
    const juego = sala.juego;
    for (let i = juego.luces.length - 1; i >= 0; i--) {
        const luz = juego.luces[i];
        const ahora = Date.now();
        // La coge el jugador más cercano que llegue. Con el imán se llega desde
        // 3 veces más lejos, pero solo si no hay ninguna pared en medio.
        let quien = null, mejor = Infinity;
        juego.jugadores.forEach(function(j) {
            const d = Math.hypot(j.x - luz.x, j.y - luz.y);
            const alcance = efectoActivo(juego, j.id, "iman", ahora) ? RADIO_IMAN : DISTANCIA_RECOGER;
            if (d > alcance || d >= mejor) return;
            if (d > DISTANCIA_RECOGER && !lineaLibre(juego.mapa, j.x, j.y, luz.x, luz.y)) return;
            quien = j; mejor = d;
        });
        if (!quien) continue;

        // Puntos dobles: solo si el efecto sigue activo en el momento de cogerla
        const doble = efectoActivo(juego, quien.id, "doble", ahora);
        const puntos = (luz.especial ? PUNTOS_ESPECIAL : PUNTOS_NORMAL) * (doble ? 2 : 1);
        quien.puntos += puntos;
        contarLuz(juego, quien.id, luz.especial);
        juego.luces.splice(i, 1);
        juego.pendientes.push(Date.now() + ESPERA_NUEVA_LUZ);

        juego.io.to(sala.id).emit("luzRecogida", {
            idJugador: quien.id, x: luz.x, y: luz.y, especial: luz.especial, puntos: puntos, doble: doble
        });
    }
}

// ==========================================
// CRISTALES ESPECIALES
// ==========================================

function efectoActivo(juego, idJugador, nombre, ahora) {
    const e = juego.efectos[idJugador];
    return !!e && ahora < e[nombre];
}

// ¿Se ve la luz desde el jugador sin ninguna pared en medio?
// Se mira cada 4 px de la línea que los une.
function lineaLibre(mapa, x1, y1, x2, y2) {
    const pasos = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 4));
    for (let p = 0; p <= pasos; p++) {
        const x = x1 + (x2 - x1) * p / pasos, y = y1 + (y2 - y1) * p / pasos;
        const c = Math.floor(x / mapa.celda), f = Math.floor(y / mapa.celda);
        if (!mapa.paso[f] || mapa.paso[f][c] !== "1") return false;
    }
    return true;
}

// Casillas andando desde (x, y) a todas las demás (búsqueda en anchura)
function distanciasAndando(juego, x, y) {
    const mapa = juego.mapa, alc = juego.alcanzables;
    const ancho = mapa.columnas;
    const dist = new Int32Array(mapa.filas * mapa.columnas).fill(-1);
    const c0 = Math.floor(x / mapa.celda), f0 = Math.floor(y / mapa.celda);
    if (!alc[f0] || !alc[f0][c0]) return dist;
    const cola = [f0 * ancho + c0];
    dist[cola[0]] = 0;
    for (let i = 0; i < cola.length; i++) {
        const k = cola[i], f = Math.floor(k / ancho), c = k % ancho;
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function(d) {
            const nf = f + d[0], nc = c + d[1];
            if (nf < 0 || nc < 0 || nf >= mapa.filas || nc >= ancho || !alc[nf][nc]) return;
            const nk = nf * ancho + nc;
            if (dist[nk] !== -1) return;
            dist[nk] = dist[k] + 1;
            cola.push(nk);
        });
    }
    return dist;
}

// Sitio justo para un cristal: accesible, lejos de todos y a una distancia
// andando parecida para cada jugador (que nadie salga con ventaja).
function sitioParaCristal(juego) {
    if (!juego.alcanzables) juego.alcanzables = colisiones.celdasAlcanzables(juego.mapa);
    const mapa = juego.mapa;
    const mapas = juego.jugadores.map(function(j) { return distanciasAndando(juego, j.x, j.y); });
    // Se mira cada casilla del mapa donde cabe un jugador y a la que se llega andando
    const candidatos = [];
    for (let f = 0; f < mapa.filas; f++) {
        for (let c = 0; c < mapa.columnas; c++) {
            if (!juego.alcanzables[f][c]) continue;
            const x = (c + 0.5) * mapa.celda, y = (f + 0.5) * mapa.celda;
            if (!colisiones.puedeEstar(mapa, x, y)) continue;
            if (juego.luces.some(function(l) { return Math.hypot(l.x - x, l.y - y) < 24; })) continue;
            const k = f * mapa.columnas + c;
            const d = mapas.map(function(m) { return m[k]; });
            if (d.length === 0 || d.some(function(v) { return v < 0; })) continue;
            const minimo = Math.min.apply(null, d), maximo = Math.max.apply(null, d);
            candidatos.push({ x: x, y: y, minimo: minimo, diferencia: maximo - minimo, distancias: d });
        }
    }
    if (candidatos.length === 0) return null;
    // Primero los que están lejos de todos; si no hay, se usan todos
    let lejos = candidatos.filter(function(c) { return c.minimo >= CRISTAL_DISTANCIA_MINIMA; });
    if (lejos.length === 0) lejos = candidatos;
    // Los más igualados (menor diferencia entre el más cerca y el más lejos);
    // con un solo jugador, los más lejanos
    lejos.sort(function(a, b) { return a.diferencia - b.diferencia || b.minimo - a.minimo; });
    const mejores = lejos.slice(0, 5);
    return mejores[Math.floor(Math.random() * mejores.length)];
}

function elegirTipoCristal(juego) {
    const posibles = TIPOS_CRISTAL.filter(function(t) { return t.tipo !== juego.ultimoTipoCristal; });
    const total = posibles.reduce(function(s, t) { return s + t.peso; }, 0);
    let r = Math.random() * total;
    for (let i = 0; i < posibles.length; i++) {
        r -= posibles[i].peso;
        if (r < 0) return posibles[i].tipo;
    }
    return posibles[0].tipo;
}

function siguienteCristal(ahora) {
    return ahora + CRISTAL_ESPERA_MIN + Math.random() * (CRISTAL_ESPERA_MAX - CRISTAL_ESPERA_MIN);
}

// Cada vuelta del bucle: aparecer, desaparecer o ser recogido
function actualizarCristal(sala, ahora) {
    const juego = sala.juego;
    const c = juego.cristal;
    if (c) {
        // ¿Lo coge alguien? (el más cercano, siempre con el alcance normal)
        let quien = null, mejor = Infinity;
        juego.jugadores.forEach(function(j) {
            const d = Math.hypot(j.x - c.x, j.y - c.y);
            if (d <= DISTANCIA_RECOGER && d < mejor) { quien = j; mejor = d; }
        });
        if (quien) {
            darCristal(sala, quien, c, ahora);
            juego.cristal = null;
            juego.proximoCristal = siguienteCristal(ahora);
        } else if (ahora >= c.hasta) {
            juego.cristal = null;
            juego.proximoCristal = siguienteCristal(ahora);
            juego.io.to(sala.id).emit("cristalDesaparecido", { id: c.id });
        }
        return;
    }
    if (ahora < juego.proximoCristal) return;
    const sitio = sitioParaCristal(juego);
    if (!sitio) { juego.proximoCristal = ahora + 2000; return; }   // se reintenta en 2 s
    const tipo = elegirTipoCristal(juego);
    juego.ultimoTipoCristal = tipo;
    juego.contadorCristales++;
    juego.cristal = { id: juego.contadorCristales, tipo: tipo, x: sitio.x, y: sitio.y, hasta: ahora + CRISTAL_DURA };
    juego.io.to(sala.id).emit("cristalAparecido", { id: juego.cristal.id, tipo: tipo, x: sitio.x, y: sitio.y });
}

function darCristal(sala, jugador, cristal, ahora) {
    const juego = sala.juego;
    const efectos = juego.efectos[jugador.id];
    let puntos = 0;
    if (cristal.tipo === "dorado") {
        puntos = PUNTOS_DORADO;           // los puntos dobles no se aplican al cristal
        jugador.puntos += puntos;
    } else if (cristal.tipo === "energia") {
        // Cristal de energía: el destello queda listo al momento
        const d = juego.destello[jugador.id];
        if (d) d.listo = 0;
    } else if (cristal.tipo === "iman") {
        efectos.iman = ahora + EFECTO_IMAN;
    } else if (cristal.tipo === "doble") {
        efectos.doble = ahora + EFECTO_DOBLE;
    }
    const est = juego.estadisticas[jugador.id];
    if (est) est.cristales++;
    juego.io.to(sala.id).emit("cristalRecogido", {
        id: cristal.id, idJugador: jugador.id, tipo: cristal.tipo, x: cristal.x, y: cristal.y, puntos: puntos
    });
}

// Milisegundos que le quedan a cada efecto de un jugador (solo los activos)
function efectosRestantes(juego, idJugador, ahora) {
    const e = juego.efectos[idJugador];
    const quedan = {};
    if (!e) return quedan;
    ["iman", "doble"].forEach(function(n) {
        if (ahora < e[n]) quedan[n] = e[n] - ahora;
    });
    return quedan;
}

// ==========================================
// DESTELLO: bloquea a los rivales cercanos
// ==========================================
// El jugador pulsa Espacio. Si su destello está cargado, los rivales a menos
// de 3 casillas (sin pared en medio) se quedan quietos 1,5 s. Después tienen
// 3 s de protección para que no los bloqueen una y otra vez.
function lanzarDestello(sala, idJugador) {
    const juego = sala.juego;
    if (!juego || juego.terminada || !juego.bucle) return;
    const quien = juego.jugadores.find(function(j) { return j.id === idJugador; });
    const d = juego.destello[idJugador];
    if (!quien || !d) return;
    const ahora = Date.now();
    if (ahora < d.listo || ahora < d.bloqueadoHasta) return;   // sin cargar o bloqueado

    d.listo = ahora + DESTELLO_RECARGA;
    const afectados = [];
    juego.jugadores.forEach(function(r) {
        if (r.id === idJugador) return;
        const dr = juego.destello[r.id];
        if (!dr || ahora < dr.inmuneHasta) return;
        if (Math.hypot(r.x - quien.x, r.y - quien.y) > DESTELLO_RADIO) return;
        if (!lineaLibre(juego.mapa, quien.x, quien.y, r.x, r.y)) return;
        dr.bloqueadoHasta = ahora + BLOQUEO_DURA;
        dr.inmuneHasta = ahora + BLOQUEO_DURA + INMUNE_TRAS_BLOQUEO;
        delete juego.teclas[r.id];          // se para en seco
        afectados.push(r.id);
    });
    const est = juego.estadisticas[idJugador];
    if (est) est.bloqueos = (est.bloqueos || 0) + afectados.length;
    juego.io.to(sala.id).emit("destello", { idJugador: idJugador, x: quien.x, y: quien.y, afectados: afectados });
}

// Estadísticas de una luz cogida: tipo, primera luz y series
function contarLuz(juego, idJugador, especial) {
    const est = juego.estadisticas[idJugador];
    if (!est) return;
    const ahora = Date.now();
    if (especial) est.especiales++;
    else est.normales++;
    if (est.primeraLuz === null) est.primeraLuz = ahora - juego.inicio;
    est.serie = (est.ultimaLuz && ahora - est.ultimaLuz < SERIE_MAXIMA_ESPERA) ? est.serie + 1 : 1;
    est.mejorSerie = Math.max(est.mejorSerie, est.serie);
    est.ultimaLuz = ahora;
}

// Estadísticas que se envían al final (números redondos y fáciles de leer)
function resumenEstadisticas(est) {
    return {
        normales: est.normales,
        especiales: est.especiales,
        metros: Math.round(est.distancia / PX_POR_METRO),
        mejorSerie: est.mejorSerie,
        cristales: est.cristales,
        bloqueos: est.bloqueos || 0,
        primeraLuz: est.primeraLuz === null ? null : Math.round(est.primeraLuz / 100) / 10   // segundos, con 1 decimal
    };
}

// Títulos: como mucho uno por jugador, solo si el valor es mayor que 0
// y solo si nadie más tiene el mismo récord (sin empates).
function calcularTitulos(ranking) {
    const titulos = {};
    const reglas = [
        { titulo: "cristales",   valor: function(r) { return r.estadisticas.especiales; }, mejor: "mayor" },
        { titulo: "explorador",  valor: function(r) { return r.estadisticas.metros; },     mejor: "mayor" },
        { titulo: "racha",       valor: function(r) { return r.estadisticas.mejorSerie >= 2 ? r.estadisticas.mejorSerie : 0; }, mejor: "mayor" },
        { titulo: "relampago",   valor: function(r) { return r.estadisticas.primeraLuz; }, mejor: "menor" }
    ];
    if (ranking.length < 2) return titulos;   // con un solo jugador no hay con quién comparar
    reglas.forEach(function(regla) {
        const validos = ranking.filter(function(r) {
            const v = regla.valor(r);
            return v !== null && v > 0;
        });
        if (validos.length === 0) return;
        const valores = validos.map(regla.valor);
        const record = regla.mejor === "mayor" ? Math.max.apply(null, valores) : Math.min.apply(null, valores);
        const conRecord = validos.filter(function(r) { return regla.valor(r) === record; });
        if (conRecord.length !== 1) return;   // empate: nadie se lo lleva
        const id = conRecord[0].id;
        if (!titulos[id]) titulos[id] = regla.titulo;
    });
    return titulos;
}

function reponerLuces(juego, ahora) {
    for (let i = juego.pendientes.length - 1; i >= 0; i--) {
        if (ahora < juego.pendientes[i]) continue;
        if (ponerLuz(juego)) juego.pendientes.splice(i, 1);
        // si no hay sitio libre, se vuelve a intentar en la siguiente vuelta
    }
}

function estadoParaEnviar(juego, ahora) {
    return {
        tiempo: Math.max(0, juego.fin - ahora),
        jugadores: juego.jugadores.map(function(j) {
            const d = juego.destello[j.id];
            return {
                id: j.id, x: Math.round(j.x * 10) / 10, y: Math.round(j.y * 10) / 10, puntos: j.puntos,
                // Carga del destello (0 a 1) y si está bloqueado ahora
                destello: d ? Math.round(Math.min(1, 1 - Math.max(0, d.listo - ahora) / DESTELLO_RECARGA) * 100) / 100 : 1,
                bloqueado: d ? ahora < d.bloqueadoHasta : false,
                efectos: efectosRestantes(juego, j.id, ahora)
            };
        }),
        luces: juego.luces,
        cristal: juego.cristal ? { id: juego.cristal.id, tipo: juego.cristal.tipo, x: juego.cristal.x, y: juego.cristal.y } : null
    };
}


// ==========================================
// FINAL DE LA PARTIDA
// ==========================================

// motivo: "tiempo" (se acabó), "solo" (queda un jugador) o "vacia" (no queda nadie)
function terminarPartida(sala, motivo) {
    const juego = sala.juego;
    if (!juego || juego.terminada) return;
    juego.terminada = true;
    clearInterval(juego.bucle);
    // Se acaban todos los efectos y el cristal que hubiera
    juego.cristal = null;
    Object.keys(juego.efectos).forEach(function(id) { juego.efectos[id] = { iman: 0, doble: 0 }; });
    Object.keys(juego.destello).forEach(function(id) { juego.destello[id].bloqueadoHasta = 0; });

    const ranking = juego.jugadores.slice().sort(function(a, b) { return b.puntos - a.puntos; })
        .map(function(j) {
            const est = juego.estadisticas[j.id];
            return {
                id: j.id, nombre: j.nombre, color: j.color, puntos: j.puntos,
                estadisticas: est ? resumenEstadisticas(est) : null
            };
        });

    // Ganadores: los que tienen la puntuación más alta (puede haber empate).
    // Si nadie ha cogido ninguna luz, no gana nadie.
    // Si queda un solo jugador porque los demás se han ido, gana él.
    let ganadores = [];
    if (motivo === "solo" && ranking.length === 1) {
        ganadores = [ranking[0].id];
    } else if (ranking.length > 0 && ranking[0].puntos > 0) {
        const maximo = ranking[0].puntos;
        ganadores = ranking.filter(function(j) { return j.puntos === maximo; })
            .map(function(j) { return j.id; });
    }

    if (motivo !== "vacia" && juego.io) {
        // Totales de la partida para la cabecera del panel final
        const totales = { luces: 0, especiales: 0, metros: 0 };
        ranking.forEach(function(r) {
            if (!r.estadisticas) return;
            totales.luces += r.estadisticas.normales + r.estadisticas.especiales;
            totales.especiales += r.estadisticas.especiales;
            totales.metros += r.estadisticas.metros;
        });
        juego.io.to(sala.id).emit("partidaTerminada", {
            motivo: motivo,
            ranking: ranking,
            ganadores: ganadores,
            titulos: calcularTitulos(ranking.filter(function(r) { return r.estadisticas; })),
            totales: totales
        });
    }

    sala.juego = null;
    if (juego.alTerminar) juego.alTerminar(sala, motivo);
}

// Quita a un jugador de la partida (abandona o se desconecta)
function quitarJugador(sala, idJugador) {
    const juego = sala.juego;
    if (!juego) return;

    juego.jugadores = juego.jugadores.filter(function(j) {
        return j.id !== idJugador;
    });
    delete juego.teclas[idJugador];   // sus teclas dejan de contar
    delete juego.efectos[idJugador];  // y sus efectos
    delete juego.destello[idJugador];

    // Partida en marcha con un solo jugador: gana él. Sin nadie: se acaba sin ganador.
    // Si solo quedan bots, también se acaba (no queda nadie jugando de verdad).
    const personas = juego.jugadores.filter(function(j) { return !j.bot; }).length;
    if (juego.bucle && !juego.terminada) {
        if (personas === 0) terminarPartida(sala, "vacia");
        else if (juego.jugadores.length === 1) terminarPartida(sala, "solo");
    }
}


module.exports = {
    crearPartida: crearPartida,
    empezarPartida: empezarPartida,
    cambiarTeclas: cambiarTeclas,
    lanzarDestello: lanzarDestello,
    quitarJugador: quitarJugador,
    _moverParaPruebas: moverJugadores,  // solo lo usan las pruebas automáticas
    _recogerParaPruebas: recogerLuces,
    _cristalParaPruebas: actualizarCristal,
    _sitioCristalParaPruebas: sitioParaCristal,
    _distanciasParaPruebas: distanciasAndando
};
