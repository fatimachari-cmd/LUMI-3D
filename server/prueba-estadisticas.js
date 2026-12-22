// ==========================================
// PRUEBAS DE LAS ESTADÍSTICAS DEL FINAL (fase 2)
// ==========================================
// Ejecutar con:   node server/prueba-estadisticas.js   (tarda unos 6 segundos)
//
// Comprueba en el servidor, sin navegador:
//  1. Las luces normales y especiales contadas cuadran con los puntos.
//  2. La distancia solo cuenta lo que el jugador se ha movido de verdad.
//  3. La mejor serie y la primera luz se calculan bien.
//  4. Los títulos: uno por jugador como mucho y sin empates.
//  5. El ranking, los puntos y el ganador siguen igual que antes.
//  6. Si los demás abandonan, el que queda gana y también recibe sus estadísticas.

process.env.LUMI_DURACION = "60";
const juego = require("./juego");

let fallos = 0;
function ok(condicion, texto) {
    console.log((condicion ? "  OK    " : "  FALLO ") + texto);
    if (!condicion) fallos++;
}
const espera = function(ms) { return new Promise(function(r) { setTimeout(r, ms); }); };

function nuevaSala(id, cuantos) {
    const jugadores = [];
    for (let i = 1; i <= cuantos; i++) jugadores.push({ id: "j" + i, nombre: "Jugador " + i });
    return { id: id, jugadores: jugadores };
}
function ioFalso(guardar) {
    return { to: function() { return { emit: function(evento, datos) { guardar(evento, datos); } }; } };
}

// Pone al jugador encima de una luz del tipo pedido (si la hay) y deja que el bucle la recoja
async function cogerLuz(sala, idJugador, especial) {
    const j = sala.juego.jugadores.find(function(x) { return x.id === idJugador; });
    const luz = sala.juego.luces.find(function(l) { return l.especial === especial; });
    if (!luz) return false;
    j.x = luz.x; j.y = luz.y;
    await espera(80);
    return true;
}

(async function() {
    console.log("Partida de 2 jugadores");
    const sala = nuevaSala("EST", 2);
    juego.crearPartida(sala);
    let fin = null;
    juego.empezarPartida(sala, ioFalso(function(e, d) { if (e === "partidaTerminada") fin = d; }), function() {});

    await espera(400);
    // j1: 3 normales seguidas (serie de 3) y una especial si hay
    const cogidas = { normales: 0, especiales: 0 };
    for (let i = 0; i < 3; i++) if (await cogerLuz(sala, "j1", false)) cogidas.normales++;
    if (await cogerLuz(sala, "j1", true)) cogidas.especiales++;
    const puntosJ1 = sala.juego.jugadores[0].puntos;

    // j2: se mueve con las teclas 2 segundos hacia la derecha y hacia abajo
    const j2 = sala.juego.jugadores[1];
    const inicioJ2 = { x: j2.x, y: j2.y };
    let recorrido = 0, ultimo = { x: j2.x, y: j2.y };
    for (let t = 0; t < 20; t++) {
        juego.cambiarTeclas(sala, "j2", { derecha: true, abajo: t % 2 === 0, arriba: false, izquierda: false });
        await espera(100);
        recorrido += Math.hypot(j2.x - ultimo.x, j2.y - ultimo.y);
        ultimo = { x: j2.x, y: j2.y };
    }
    juego.cambiarTeclas(sala, "j2", { derecha: false, abajo: false, arriba: false, izquierda: false });
    await espera(150);
    recorrido += Math.hypot(j2.x - ultimo.x, j2.y - ultimo.y);

    sala.juego.fin = Date.now();   // terminar ya por tiempo
    await espera(150);

    ok(fin !== null && fin.motivo === "tiempo", "la partida termina por tiempo y envía el resultado");
    const r1 = fin.ranking.find(function(r) { return r.id === "j1"; });
    const r2 = fin.ranking.find(function(r) { return r.id === "j2"; });
    ok(r1.estadisticas.normales === cogidas.normales && r1.estadisticas.especiales === cogidas.especiales,
        "j1: " + r1.estadisticas.normales + " normales y " + r1.estadisticas.especiales + " especiales, como las recogidas");
    ok(r1.puntos === r1.estadisticas.normales * 100 + r1.estadisticas.especiales * 300 && r1.puntos === puntosJ1,
        "j1: los puntos (" + r1.puntos + ") cuadran con las luces (100 y 300 puntos)");
    ok(r1.estadisticas.mejorSerie === cogidas.normales + cogidas.especiales, "j1: mejor serie " + r1.estadisticas.mejorSerie);
    ok(r1.estadisticas.primeraLuz !== null && r1.estadisticas.primeraLuz >= 0.3 && r1.estadisticas.primeraLuz < 2,
        "j1: primera luz a los " + r1.estadisticas.primeraLuz + " s");
    ok(Math.abs(r2.estadisticas.metros - Math.round(recorrido / 32)) <= 1 && r2.estadisticas.metros > 0,
        "j2: distancia " + r2.estadisticas.metros + " m (medido en la prueba: " + (recorrido / 32).toFixed(1) + " m)");
    ok(r2.estadisticas.normales === 0 && r2.estadisticas.primeraLuz === null && r2.puntos === 0, "j2: sin luces, sin primera luz, 0 puntos");
    ok(fin.ranking[0].id === "j1" && fin.ganadores.length === 1 && fin.ganadores[0] === "j1", "ranking y ganador igual que antes: gana j1");
    ok(fin.totales.luces === cogidas.normales + cogidas.especiales && fin.totales.metros === r1.estadisticas.metros + r2.estadisticas.metros,
        "totales: " + fin.totales.luces + " luces, " + fin.totales.especiales + " especiales, " + fin.totales.metros + " m");
    const ids = Object.keys(fin.titulos);
    ok(ids.every(function(id) { return ["j1", "j2"].includes(id); }) && fin.titulos.j1 && fin.titulos.j2 === "explorador" || fin.titulos.j2 === undefined,
        "títulos: " + JSON.stringify(fin.titulos));
    ok(sala.juego === null, "la sala queda libre para otra partida");

    console.log("Abandono: 3 jugadores, se van 2");
    const sala2 = nuevaSala("EST2", 3);
    juego.crearPartida(sala2);
    let fin2 = null;
    juego.empezarPartida(sala2, ioFalso(function(e, d) { if (e === "partidaTerminada") fin2 = d; }), function() {});
    await espera(300);
    await cogerLuz(sala2, "j3", false);
    juego.quitarJugador(sala2, "j1");
    juego.quitarJugador(sala2, "j2");
    await espera(100);
    ok(fin2 && fin2.motivo === "solo" && fin2.ganadores[0] === "j3", "gana el que se queda (j3)");
    ok(fin2.ranking.length === 1 && fin2.ranking[0].estadisticas.normales === 1, "j3 recibe sus estadísticas (1 luz normal)");
    ok(Object.keys(fin2.titulos).length === 0, "con un solo jugador no se dan títulos");

    console.log(fallos === 0 ? "\nTodo correcto." : "\n" + fallos + " fallo(s).");
    process.exit(fallos === 0 ? 0 : 1);
})();
