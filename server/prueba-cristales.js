// ==========================================
// PRUEBAS DE LA FASE 4: cristales especiales
// ==========================================
// Ejecutar con:   node server/prueba-cristales.js   (tarda unos 5 segundos)
//
// Comprueba en el servidor, sin navegador:
//  1. Los cristales aparecen en sitios accesibles, uno solo a la vez.
//  2. Nadie tiene ventaja: la distancia andando es parecida para todos.
//  3. Si nadie lo coge, desaparece a los 15 s.
//  4. Cada recompensa funciona: +1000, destello recargado, imán y puntos x2.
//  5. Los puntos x2 solo cuentan para las luces cogidas durante el efecto.
//  6. El imán no coge luces a través de las paredes.
//  7. Los efectos se acaban a su hora y también al terminar la partida.
//  8. Las estadísticas finales cuentan los cristales de cada jugador.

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
const io = { to: function() { return { emit: function(e, d) { eventos.push({ e: e, d: d }); } }; } };
const ultimo = function(nombre) { const l = eventos.filter(function(x) { return x.e === nombre; }); return l.length ? l[l.length - 1].d : null; };

// Partida con el bucle parado: así cada paso lo damos nosotros
function partida(id, cuantos) {
    const jugadores = [];
    for (let i = 1; i <= cuantos; i++) jugadores.push({ id: "j" + i, nombre: "Jugador " + i });
    const sala = { id: id, jugadores: jugadores };
    juego.crearPartida(sala);
    juego.empezarPartida(sala, io, function() {});
    clearInterval(sala.juego.bucle);
    eventos = [];
    return sala;
}

// Pone una luz de prueba (y quita las demás para que no molesten)
function soloEstaLuz(sala, x, y, especial) {
    sala.juego.luces = [{ id: 9999, x: x, y: y, especial: !!especial }];
    sala.juego.pendientes = [];
}
function lejosDeTodo(sala) {   // aparta a los jugadores para que no cojan nada sin querer
    sala.juego.jugadores.forEach(function(j, i) { j.x = sala.juego.mapa.salidas[i].x; j.y = sala.juego.mapa.salidas[i].y; });
}

(async function() {
    // ----- 1 y 2: sitio del cristal -----
    console.log("Sitio de los cristales (20 partidas de 4 jugadores)");
    let accesibles = 0, total = 0, sumaDif = 0, sumaDifAzar = 0, lejos = 0;
    for (let p = 0; p < 20; p++) {
        const sala = partida("SITIO" + p, 4);
        const jg = sala.juego;
        const alc = colisiones.celdasAlcanzables(jg.mapa);
        const sitio = juego._sitioCristalParaPruebas(jg);
        total++;
        if (sitio && colisiones.puntoAccesible(jg.mapa, alc, sitio.x, sitio.y)) accesibles++;
        if (sitio && sitio.minimo >= 12) lejos++;
        sumaDif += sitio ? sitio.diferencia : 999;
        // Para comparar: un punto de luz cualquiera al azar
        const mapas = jg.jugadores.map(function(j) { return juego._distanciasParaPruebas(jg, j.x, j.y); });
        const azar = jg.puntosLuz[Math.floor(Math.random() * jg.puntosLuz.length)];
        const k = Math.floor(azar.y / jg.mapa.celda) * jg.mapa.columnas + Math.floor(azar.x / jg.mapa.celda);
        const d = mapas.map(function(m) { return m[k]; });
        sumaDifAzar += Math.max.apply(null, d) - Math.min.apply(null, d);
    }
    ok(accesibles === total, accesibles + "/" + total + " cristales en un sitio accesible y transitable");
    ok(lejos === total, lejos + "/" + total + " a 12 casillas o más andando del jugador más cercano");
    ok(sumaDif / total < sumaDifAzar / total / 2,
        "diferencia media de distancia entre el jugador más cerca y el más lejos: " + (sumaDif / total).toFixed(1) +
        " casillas (un sitio al azar: " + (sumaDifAzar / total).toFixed(1) + ")");

    // ----- 1 y 3: aparece uno solo y desaparece a los 15 s -----
    console.log("Aparecer y desaparecer");
    let sala = partida("CICLO", 2);
    let jg = sala.juego;
    const t0 = Date.now();
    juego._cristalParaPruebas(sala, t0 + 14000);
    ok(jg.cristal === null, "antes de los 15 s no hay cristal");
    juego._cristalParaPruebas(sala, t0 + 15100);
    ok(jg.cristal !== null && ultimo("cristalAparecido") !== null, "a los 15 s aparece el primero (" + (jg.cristal && jg.cristal.tipo) + ")");
    const primero = jg.cristal;
    jg.proximoCristal = 0;
    juego._cristalParaPruebas(sala, t0 + 16000);
    ok(jg.cristal === primero && eventos.filter(function(x) { return x.e === "cristalAparecido"; }).length === 1, "nunca hay dos a la vez");
    juego._cristalParaPruebas(sala, primero.hasta - 10);
    ok(jg.cristal === primero, "a los 14,99 s sigue ahí");
    juego._cristalParaPruebas(sala, primero.hasta);
    ok(jg.cristal === null && ultimo("cristalDesaparecido").id === primero.id, "a los 15 s desaparece si nadie lo coge");
    const espera1 = jg.proximoCristal - primero.hasta;
    ok(espera1 >= 20000 && espera1 <= 25000, "el siguiente sale " + (espera1 / 1000).toFixed(1) + " s después");
    // Tipos: el mismo no sale dos veces seguidas
    let repetidos = 0, anterior = null;
    const vistos = {};
    for (let i = 0; i < 200; i++) {
        jg.cristal = null; jg.proximoCristal = 0;
        juego._cristalParaPruebas(sala, Date.now());
        if (!jg.cristal) continue;
        vistos[jg.cristal.tipo] = (vistos[jg.cristal.tipo] || 0) + 1;
        if (jg.cristal.tipo === anterior) repetidos++;
        anterior = jg.cristal.tipo;
    }
    ok(repetidos === 0 && Object.keys(vistos).length === 4, "200 cristales: los 4 tipos salen y ninguno se repite seguido " + JSON.stringify(vistos));

    // ----- 4: recompensas -----
    console.log("Recompensas");
    sala = partida("PREMIO", 2); jg = sala.juego;
    const j1 = jg.jugadores[0];
    function darle(tipo) {
        lejosDeTodo(sala);
        jg.cristal = { id: 50, tipo: tipo, x: j1.x, y: j1.y, hasta: Date.now() + 15000 };
        juego._cristalParaPruebas(sala, Date.now());
        return ultimo("cristalRecogido");
    }
    const antes = j1.puntos;
    jg.efectos.j1.doble = Date.now() + 8000;     // con puntos x2 activos...
    const r = darle("dorado");
    ok(r && r.tipo === "dorado" && j1.puntos === antes + 1000, "dorado: +1000 puntos (y no se duplica con puntos x2)");
    jg.efectos.j1.doble = 0;

    jg.destello.j1.listo = Date.now() + 9000;     // destello gastado
    darle("energia");
    ok(jg.destello.j1.listo === 0, "energía: el destello queda listo al momento");

    darle("iman");
    const quedaI = jg.efectos.j1.iman - Date.now();
    ok(quedaI > 5500 && quedaI <= 6000, "imán: dura 6 s");
    darle("doble");
    const quedaD = jg.efectos.j1.doble - Date.now();
    ok(quedaD > 7500 && quedaD <= 8000, "puntos x2: duran 8 s");
    jg.efectos.j1 = { iman: 0, doble: 0 };

    // ----- 5: puntos x2 solo durante el efecto -----
    console.log("Puntos dobles");
    lejosDeTodo(sala);
    jg.efectos.j1.doble = Date.now() + 300;
    soloEstaLuz(sala, j1.x, j1.y, false);
    let p0 = j1.puntos;
    juego._recogerParaPruebas(sala);
    ok(j1.puntos === p0 + 200 && ultimo("luzRecogida").doble === true, "luz normal durante el efecto: +200");
    soloEstaLuz(sala, j1.x, j1.y, true);
    p0 = j1.puntos;
    juego._recogerParaPruebas(sala);
    ok(j1.puntos === p0 + 600, "luz azul durante el efecto: +600");
    await espera(350);
    soloEstaLuz(sala, j1.x, j1.y, false);
    p0 = j1.puntos;
    juego._recogerParaPruebas(sala);
    ok(j1.puntos === p0 + 100 && ultimo("luzRecogida").doble === false, "luz cogida justo después de los 8 s: +100 (ya no cuenta doble)");
    const j2 = jg.jugadores[1];
    jg.efectos.j1.doble = Date.now() + 5000;
    soloEstaLuz(sala, j2.x, j2.y, false);
    p0 = j2.puntos;
    juego._recogerParaPruebas(sala);
    ok(j2.puntos === p0 + 100, "el efecto es solo de quien cogió el cristal: el otro jugador sigue con +100");
    jg.efectos.j1.doble = 0;

    // ----- 6: el imán y las paredes -----
    console.log("Imán y paredes");
    const mapa = jg.mapa;
    const alc = colisiones.celdasAlcanzables(mapa);
    let conPared = null, sinPared = null;
    function linea(x1, y1, x2, y2) {
        for (let p = 0; p <= 30; p++) {
            const x = x1 + (x2 - x1) * p / 30, y = y1 + (y2 - y1) * p / 30;
            const c = Math.floor(x / mapa.celda), f = Math.floor(y / mapa.celda);
            if (!mapa.paso[f] || mapa.paso[f][c] !== "1") return false;
        }
        return true;
    }
    for (let f = 3; f < mapa.filas - 3 && (!conPared || !sinPared); f++) {
        for (let c = 3; c < mapa.columnas - 7 && (!conPared || !sinPared); c++) {
            const x = (c + 0.5) * mapa.celda, y = (f + 0.5) * mapa.celda, x2 = x + 60;
            if (!colisiones.puedeEstar(mapa, x, y) || !colisiones.puntoAccesible(mapa, alc, x2, y)) continue;
            if (!conPared && !linea(x, y, x2, y)) conPared = { x: x, y: y, x2: x2 };
            if (!sinPared && linea(x, y, x2, y)) sinPared = { x: x, y: y, x2: x2 };
        }
    }
    ok(sinPared !== null, "encontrado en el mapa un tramo de 60 px sin pared");
    // Caso con pared: el mismo tramo, con una casilla de pared en medio (puesta solo para la prueba)
    const filaPared = Math.floor(sinPared.y / mapa.celda), colPared = Math.floor((sinPared.x + 30) / mapa.celda);
    const filaOriginal = mapa.paso[filaPared];
    conPared = sinPared;
    lejosDeTodo(sala);
    jg.efectos.j1.iman = Date.now() + 6000;
    j1.x = sinPared.x; j1.y = sinPared.y;
    soloEstaLuz(sala, sinPared.x2, sinPared.y, false);
    juego._recogerParaPruebas(sala);
    ok(jg.luces.length === 0, "imán: coge la luz a 60 px si no hay pared en medio");
    mapa.paso[filaPared] = filaOriginal.slice(0, colPared) + "0" + filaOriginal.slice(colPared + 1);
    j1.x = conPared.x; j1.y = conPared.y;
    soloEstaLuz(sala, conPared.x2, conPared.y, false);
    juego._recogerParaPruebas(sala);
    ok(jg.luces.length === 1, "imán: NO coge la luz a 60 px con una pared en medio");
    mapa.paso[filaPared] = filaOriginal;
    jg.efectos.j1.iman = 0;
    j1.x = sinPared.x; j1.y = sinPared.y;
    soloEstaLuz(sala, sinPared.x2, sinPared.y, false);
    juego._recogerParaPruebas(sala);
    ok(jg.luces.length === 1, "sin imán: a 60 px no se coge (alcance normal 24 px)");

    // ----- 7 y 8: fin de la partida y estadísticas -----
    console.log("Final de la partida");
    sala = partida("FIN", 2); jg = sala.juego;
    const a = jg.jugadores[0], b = jg.jugadores[1];
    lejosDeTodo(sala);
    jg.cristal = { id: 1, tipo: "doble", x: a.x, y: a.y, hasta: Date.now() + 15000 };
    juego._cristalParaPruebas(sala, Date.now());
    jg.proximoCristal = 0; jg.cristal = { id: 2, tipo: "iman", x: a.x, y: a.y, hasta: Date.now() + 15000 };
    juego._cristalParaPruebas(sala, Date.now());
    jg.cristal = { id: 3, tipo: "dorado", x: b.x, y: b.y, hasta: Date.now() + 15000 };
    juego._cristalParaPruebas(sala, Date.now());
    jg.cristal = { id: 4, tipo: "energia", x: 0, y: 0, hasta: Date.now() + 15000 };   // uno sin recoger
    jg.fin = Date.now();
    juego.empezarPartida(sala, io, function() {});   // vuelve a poner el bucle: termina en la primera vuelta
    jg.fin = Date.now();
    await espera(150);
    const fin = ultimo("partidaTerminada");
    ok(fin !== null, "la partida termina");
    ok(Object.values(jg.efectos).every(function(e) { return e.iman === 0 && e.doble === 0; }), "al terminar se quitan todos los efectos");
    ok(jg.cristal === null, "al terminar se quita el cristal que quedaba");
    const nAntes = eventos.length;
    await espera(300);
    ok(eventos.length === nAntes, "después del final no se envía nada más");
    const ra = fin.ranking.find(function(r) { return r.id === "j1"; });
    const rb = fin.ranking.find(function(r) { return r.id === "j2"; });
    ok(ra.estadisticas.cristales === 2 && rb.estadisticas.cristales === 1, "estadísticas: j1 " + ra.estadisticas.cristales + " cristales, j2 " + rb.estadisticas.cristales);
    ok(rb.puntos === 1000 && fin.ganadores[0] === "j2", "el ganador sigue siendo el de más puntos (j2 con 1000)");

    console.log(fallos === 0 ? "\nTodo correcto." : "\n" + fallos + " fallo(s).");
    process.exit(fallos === 0 ? 0 : 1);
})();
