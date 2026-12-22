// ==========================================
// PRUEBAS DEL DESTELLO (sustituye a correr)
// ==========================================
// Ejecutar con:   node server/prueba-destello.js   (tarda unos 2 segundos)
//
// Comprueba en el servidor, sin navegador:
//  1. El destello bloquea a los rivales a menos de 3 casillas: no se mueven 1,5 s.
//  2. No bloquea a quien está lejos, ni a través de una pared, ni al que lo lanza.
//  3. Hay que esperar 12 s para lanzar otro; la carga se envía a los navegadores.
//  4. Tras un bloqueo hay 3 s de protección (nadie queda bloqueado sin parar).
//  5. El bloqueado no puede lanzar destellos; el cristal de energía lo recarga.
//  6. Al terminar la partida no queda nadie bloqueado y se cuentan los bloqueos.
//  7. Los movimientos largos siguen sin atravesar muros.

process.env.LUMI_DURACION = "120";
const juego = require("./juego");
const colisiones = require("./colisiones");

let fallos = 0;
function ok(condicion, texto) {
    console.log((condicion ? "  OK    " : "  FALLO ") + texto);
    if (!condicion) fallos++;
}
const espera = function(ms) { return new Promise(function(r) { setTimeout(r, ms); }); };

let eventos = [];
let ultimoEstado = null;
const io = { to: function() { return { emit: function(e, d) { eventos.push({ e: e, d: d }); if (e === "estadoPartida") ultimoEstado = d; } }; } };
const ultimo = function(n) { const l = eventos.filter(function(x) { return x.e === n; }); return l.length ? l[l.length - 1].d : null; };
const teclas = function(o) { return Object.assign({ arriba: false, abajo: false, izquierda: false, derecha: false }, o); };

function partida(id, cuantos) {
    const jugadores = [];
    for (let i = 1; i <= cuantos; i++) jugadores.push({ id: "j" + i, nombre: "Jugador " + i });
    const sala = { id: id, jugadores: jugadores };
    juego.crearPartida(sala);
    juego.empezarPartida(sala, io, function() {});
    clearInterval(sala.juego.bucle);
    sala.juego.bucle = 1;              // "en marcha", pero los pasos los damos nosotros
    eventos = [];
    return sala;
}

// Un tramo libre de "largo" px hacia la derecha
function tramoLibre(mapa, largo) {
    const alc = colisiones.celdasAlcanzables(mapa);
    for (let f = 3; f < mapa.filas - 3; f++) for (let c = 3; c < mapa.columnas - 8; c++) {
        if (!alc[f][c]) continue;
        const x = (c + 0.5) * mapa.celda, y = (f + 0.5) * mapa.celda;
        let libre = true;
        for (let d = 0; d <= largo && libre; d += 4) libre = colisiones.puedeEstar(mapa, x + d, y);
        if (libre) return { x: x, y: y };
    }
    return null;
}

(async function() {
    let sala = partida("DES", 3);
    let jg = sala.juego;
    const [a, b, c] = jg.jugadores;
    const sitio = tramoLibre(jg.mapa, 120);
    ok(sitio !== null, "hay un tramo libre para la prueba");
    // a en el sitio; b a 40 px (cerca); c a 100 px (lejos)
    a.x = sitio.x; a.y = sitio.y;
    b.x = sitio.x + 40; b.y = sitio.y;
    c.x = sitio.x + 100; c.y = sitio.y;

    // ----- 1 y 2 -----
    console.log("Bloqueo");
    juego.lanzarDestello(sala, "j1");
    let ev = ultimo("destello");
    ok(ev && ev.afectados.length === 1 && ev.afectados[0] === "j2", "bloquea al rival a 40 px y no al que está a 100 px (afectados: " + JSON.stringify(ev && ev.afectados) + ")");
    ok(Date.now() < jg.destello.j2.bloqueadoHasta && !(Date.now() < jg.destello.j1.bloqueadoHasta), "el que lo lanza no se bloquea a sí mismo");
    jg.teclas.j2 = Object.assign(teclas({ derecha: true }), { hora: Date.now() });
    const bx = b.x;
    juego._moverParaPruebas(jg, 0.1, Date.now());
    ok(b.x === bx, "el bloqueado no se mueve aunque pulse una flecha");
    const dura = jg.destello.j2.bloqueadoHasta - Date.now();
    ok(dura > 1400 && dura <= 1500, "el bloqueo dura 1,5 s");
    jg.teclas.j2 = Object.assign(teclas({ derecha: true }), { hora: Date.now() });
    juego._moverParaPruebas(jg, 0.1, jg.destello.j2.bloqueadoHasta + 1);
    ok(b.x > bx, "después de 1,5 s vuelve a moverse");

    // ----- 3: carga -----
    console.log("Carga");
    eventos = [];
    juego.lanzarDestello(sala, "j1");
    ok(ultimo("destello") === null, "sin esperar 12 s no se puede lanzar otro");
    const recarga = jg.destello.j1.listo - Date.now();
    ok(recarga > 11800 && recarga <= 12000, "se recarga en 12 s");
    jg.bucle = setInterval(function() {}, 1000);   // para que estadoParaEnviar tenga algo que mandar
    clearInterval(jg.bucle); jg.bucle = 1;
    // Estado que se envía
    const estado = (function() { let d = null; const io2 = { to: function() { return { emit: function(e, x) { if (e === "estadoPartida") d = x; } }; } };
        const s2 = { id: "EST", jugadores: [{ id: "x1", nombre: "X" }] }; juego.crearPartida(s2); juego.empezarPartida(s2, io2, function() {});
        return new Promise(function(r) { setTimeout(function() { clearInterval(s2.juego.bucle); r(d); }, 120); }); })();
    const est = await estado;
    ok(est && typeof est.jugadores[0].destello === "number" && est.jugadores[0].bloqueado === false, "el estado enviado lleva la carga del destello (" + (est && est.jugadores[0].destello) + ") y si está bloqueado");

    // ----- 4: protección -----
    console.log("Protección");
    jg.destello.j1.listo = 0;
    eventos = [];
    juego.lanzarDestello(sala, "j1");
    ev = ultimo("destello");
    ok(ev && ev.afectados.length === 0, "el rival recién bloqueado está protegido 3 s: no se le vuelve a bloquear");

    // ----- 2: pared en medio -----
    console.log("Paredes");
    sala = partida("PARED", 2); jg = sala.juego;
    const p1 = jg.jugadores[0], p2 = jg.jugadores[1];
    p1.x = sitio.x; p1.y = sitio.y; p2.x = sitio.x + 40; p2.y = sitio.y;
    const fila = Math.floor(sitio.y / jg.mapa.celda), col = Math.floor((sitio.x + 20) / jg.mapa.celda);
    const original = jg.mapa.paso[fila];
    jg.mapa.paso[fila] = original.slice(0, col) + "0" + original.slice(col + 1);
    juego.lanzarDestello(sala, "j1");
    ok(ultimo("destello").afectados.length === 0, "con una pared en medio no bloquea");
    jg.mapa.paso[fila] = original;

    // ----- 5: bloqueado no lanza; cristal de energía recarga -----
    console.log("Bloqueado y cristal de energía");
    jg.destello.j1.listo = 0; jg.destello.j2.listo = 0; jg.destello.j2.inmuneHasta = 0;
    juego.lanzarDestello(sala, "j1");
    ok(ultimo("destello").afectados[0] === "j2", "j1 bloquea a j2");
    eventos = [];
    juego.lanzarDestello(sala, "j2");
    ok(ultimo("destello") === null, "el bloqueado no puede lanzar su destello");
    ok(jg.destello.j1.listo > Date.now(), "j1 tiene que esperar a la recarga");
    p1.x = jg.mapa.salidas[0].x; p1.y = jg.mapa.salidas[0].y;
    jg.cristal = { id: 7, tipo: "energia", x: p1.x, y: p1.y, hasta: Date.now() + 15000 };
    juego._cristalParaPruebas(sala, Date.now());
    ok(ultimo("cristalRecogido") && jg.destello.j1.listo === 0, "el cristal de energía deja el destello listo al momento");

    // ----- 6: final -----
    console.log("Final");
    jg.destello.j2.bloqueadoHasta = Date.now() + 5000;
    clearInterval(jg.bucle);
    jg.bucle = null;
    juego.empezarPartida(sala, io, function() {});
    jg.fin = Date.now();
    await espera(150);
    const fin = ultimo("partidaTerminada");
    ok(fin && Object.values(jg.destello).every(function(d) { return d.bloqueadoHasta === 0; }), "al terminar no queda nadie bloqueado");
    const r1 = fin.ranking.find(function(r) { return r.id === "j1"; });
    ok(r1.estadisticas.bloqueos === 1, "estadísticas: j1 ha bloqueado " + r1.estadisticas.bloqueos + " vez");
    eventos = [];
    juego.lanzarDestello(sala, "j1");
    ok(eventos.length === 0, "después del final no se puede lanzar destellos");

    // ----- 7: muros -----
    console.log("Muros");
    sala = partida("MURO", 1); jg = sala.juego;
    const j = jg.jugadores[0];
    const alc = colisiones.celdasAlcanzables(jg.mapa);
    let probados = 0, atravesados = 0;
    for (let f = 2; f < jg.mapa.filas - 2 && probados < 400; f += 3) for (let cc = 2; cc < jg.mapa.columnas - 2 && probados < 400; cc += 3) {
        if (!alc[f][cc]) continue;
        [{ derecha: true }, { izquierda: true }, { arriba: true }, { abajo: true }].forEach(function(d) {
            const x = (cc + 0.5) * jg.mapa.celda, y = (f + 0.5) * jg.mapa.celda;
            if (!colisiones.puedeEstar(jg.mapa, x, y)) return;
            j.x = x; j.y = y;
            jg.teclas[j.id] = Object.assign(teclas(d), { hora: Date.now() });
            juego._moverParaPruebas(jg, 0.1, Date.now());
            probados++;
            for (let p = 1; p < 20; p++) if (!colisiones.puedeEstar(jg.mapa, x + (j.x - x) * p / 20, y + (j.y - y) * p / 20)) { atravesados++; break; }
        });
    }
    ok(probados > 100 && atravesados === 0, probados + " movimientos con 0,1 s de retraso: " + atravesados + " atraviesan un muro");

    console.log(fallos === 0 ? "\nTodo correcto." : "\n" + fallos + " fallo(s).");
    process.exit(fallos === 0 ? 0 : 1);
})();
