// ==========================================
// PRUEBAS DE LA FASE C2: jugar en el mapa generado
// ==========================================
// Ejecutar con:   node server/prueba-partida-generada.js
// (tarda unos 6 segundos: mueve jugadores en tiempo real)
//
// Comprueba en el servidor, sin navegador:
//  1. Cada partida usa un mapa generado nuevo, distinto del anterior.
//  2. Los jugadores empiezan en las salidas del mapa generado, en sitio libre.
//  3. Las luces están en puntos accesibles de ese mapa.
//  4. Al moverse, los jugadores nunca entran en una pared del mapa generado.
//  5. Lo que se envía a los navegadores es el mismo mapa con el que se juega.
//  6. La duración sigue siendo de 3 minutos.

delete process.env.LUMI_DURACION;   // la duración normal
const juego = require("./juego");
const colisiones = require("./colisiones");

let fallos = 0;
function ok(condicion, texto) {
    console.log((condicion ? "  OK    " : "  FALLO ") + texto);
    if (!condicion) fallos++;
}

// Un "io" falso: guarda lo que se enviaría a la sala
const enviados = [];
const io = { to: function() { return { emit: function(evento, datos) { enviados.push(evento); } }; } };

function nuevaSala(id, cuantos) {
    const jugadores = [];
    for (let i = 1; i <= cuantos; i++) jugadores.push({ id: "j" + i, nombre: "Jugador " + i });
    return { id: id, jugadores: jugadores };
}

// ----- 1 a 3 y 5 y 6 -----
console.log("Dos partidas seguidas en la misma sala");
const sala = nuevaSala("PRUEBA", 4);
const datos1 = juego.crearPartida(sala);
const mapa1 = sala.juego.mapa;
ok(mapa1.generado === true, "partida 1: se juega en un mapa generado (semilla " + mapa1.semilla + ")");
ok(datos1.mapa === mapa1, "partida 1: el mapa enviado es el mismo con el que se juega");
ok(datos1.duracion === 180000, "duración: " + datos1.duracion + " ms (3 minutos)");

const alcanzables1 = colisiones.celdasAlcanzables(mapa1);
ok(datos1.jugadores.every(function(j, i) {
    return j.x === mapa1.salidas[i].x && j.y === mapa1.salidas[i].y && colisiones.puedeEstar(mapa1, j.x, j.y);
}), "los 4 jugadores empiezan en las salidas del mapa generado, en sitio libre");
ok(datos1.luces.length === 8 && datos1.luces.every(function(l) {
    return colisiones.puntoAccesible(mapa1, alcanzables1, l.x, l.y);
}), "las 8 luces están en puntos accesibles del mapa generado");
ok(sala.juego.puntosLuz.length >= 24, "puntos posibles para luces: " + sala.juego.puntosLuz.length);

// Simulamos que la partida 1 termina y empieza otra en la misma sala
sala.juego = null;
const datos2 = juego.crearPartida(sala);
ok(datos2.mapa.generado === true && datos2.mapa.semilla !== mapa1.semilla && datos2.mapa.huella !== mapa1.huella,
    "partida 2: otro mapa (semilla " + datos2.mapa.semilla + ", huella " + datos2.mapa.huella + " / antes " + mapa1.huella + ")");
const distintas = datos2.mapa.baldosas.reduce(function(t, fila, f) {
    let n = 0;
    for (let c = 0; c < fila.length; c++) if (fila[c] !== mapa1.baldosas[f][c]) n++;
    return t + n;
}, 0);
ok(distintas > 100, "baldosas distintas entre los dos mapas: " + distintas + " de " + (64 * 40));
sala.juego = null;


// ----- 4. Movimiento real contra las paredes -----
console.log("Movimiento (3 segundos de partida real)");
const salaMov = nuevaSala("MOVER", 4);
juego.crearPartida(salaMov);
const mapa = salaMov.juego.mapa;
// Cada jugador va en una dirección distinta (también en diagonal)
const direcciones = [
    { derecha: true }, { izquierda: true, abajo: true }, { arriba: true }, { izquierda: true, arriba: true }
];
const inicio = salaMov.juego.jugadores.map(function(j) { return { x: j.x, y: j.y }; });
juego.empezarPartida(salaMov, io, function() {});

let muestras = 0, enPared = 0;
const repetir = setInterval(function() {
    salaMov.juego.jugadores.forEach(function(j, i) {
        juego.cambiarTeclas(salaMov, j.id, direcciones[i]);
        muestras++;
        if (!colisiones.puedeEstar(mapa, j.x, j.y)) enPared++;
    });
}, 50);

setTimeout(function() {
    clearInterval(repetir);
    const jugadores = salaMov.juego.jugadores;
    ok(enPared === 0, "posiciones revisadas: " + muestras + ", dentro de una pared: " + enPared);
    const movidos = jugadores.filter(function(j, i) { return Math.hypot(j.x - inicio[i].x, j.y - inicio[i].y) > 20; }).length;
    ok(movidos >= 3, "jugadores que han avanzado: " + movidos + " de 4");
    const parados = jugadores.filter(function(j, i) {
        return Math.hypot(j.x - inicio[i].x, j.y - inicio[i].y) < 3 * 180 - 30;   // menos de lo que daría sin chocar
    }).length;
    ok(parados >= 1, "jugadores frenados por una pared del mapa generado: " + parados);
    ok(enviados.indexOf("estadoPartida") >= 0, "el estado de la partida se envía a la sala");

    console.log(fallos === 0 ? "\nTODO CORRECTO" : "\nFALLOS: " + fallos);
    process.exit(fallos === 0 ? 0 : 1);
}, 3000);
