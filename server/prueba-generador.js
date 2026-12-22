// ==========================================
// PRUEBAS DEL GENERADOR DE MAPAS
// ==========================================
// Ejecutar con:   node server/prueba-generador.js
// (opcional: número de semillas, por defecto 1000)
//
// Comprueba:
//  1. Cada módulo de Tiled conecta su centro con sus 4 puertas (también en espejo).
//  2. La misma semilla da exactamente el mismo mapa.
//  3. 1000 semillas: mapas válidos, rechazados, distintos y tiempo de generación.
//  4. La estructura cambia de verdad (zonas, puertas, secretas), no solo las luces.
//  5. La comprobación BFS rechaza un mapa roto a propósito.
//  6. El mapa fijo actual (mapa-lpc.json) no se modifica.

const fs = require("fs");
const path = require("path");
const generador = require("./generador");
const colisiones = require("./colisiones");

const SEMILLAS = Number(process.argv[2]) || 1000;
let fallos = 0;
function ok(condicion, texto) {
    console.log((condicion ? "  OK    " : "  FALLO ") + texto);
    if (!condicion) fallos++;
}

const rutaMapaFijo = path.join(__dirname, "mapa-lpc.json");
const mapaFijoAntes = fs.readFileSync(rutaMapaFijo, "utf8");


// ----- 1. Cada módulo por separado -----
console.log("1. Módulos de prueba (" + generador.MODULOS.length + ")");
const B = 32, C = 16;
generador.MODULOS.forEach(function(mod) {
    [false, true].forEach(function(espejo) {
        // El módulo en el centro de un mapa algo más grande, con 2 baldosas libres alrededor
        const M = 2;   // margen en baldosas
        const columnas = (16 + 2 * M) * 2, filas = (10 + 2 * M) * 2;
        const paso = [];
        for (let f = 0; f < filas; f++) {
            let fila = "";
            for (let c = 0; c < columnas; c++) {
                const x = Math.floor(c / 2) - M, y = Math.floor(f / 2) - M;
                const dentro = x >= 0 && x < 16 && y >= 0 && y < 10;
                const solido = dentro && mod.solido[y][espejo ? 15 - x : x];
                fila += solido ? "0" : "1";
            }
            paso.push(fila);
        }
        const centro = { x: M * B + (espejo ? 16 * B - mod.centro.x : mod.centro.x), y: M * B + mod.centro.y };
        const mapa = { ancho: columnas * C, alto: filas * C, celda: C, columnas: columnas, filas: filas, paso: paso, salidas: [centro] };
        const alcanzables = colisiones.celdasAlcanzables(mapa);
        const fuera = {   // un punto justo fuera de cada puerta
            arriba: { x: (M + 8) * B, y: B }, abajo: { x: (M + 8) * B, y: (M + 10) * B + B },
            izquierda: { x: B, y: (M + 5) * B }, derecha: { x: (M + 16) * B + B, y: (M + 5) * B }
        };
        const sinLlegar = Object.keys(fuera).filter(function(k) {
            return !colisiones.puntoAccesible(mapa, alcanzables, fuera[k].x, fuera[k].y);
        });
        ok(sinLlegar.length === 0, mod.nombre + (espejo ? " (espejo)" : "") +
            (sinLlegar.length ? ": no llega a " + sinLlegar.join(", ") : ": centro conectado con las 4 puertas"));
    });
});


// ----- 2. Misma semilla, mismo mapa -----
console.log("2. La misma semilla da el mismo mapa");
const a = generador.generarMapa(424242), b = generador.generarMapa(424242);
const sinTiempo = function(m) { return JSON.stringify(Object.assign({}, m, { msGeneracion: 0 })); };
ok(a && b && sinTiempo(a) === sinTiempo(b), "semilla 424242 dos veces: huella " + (a && a.huella) + " = " + (b && b.huella));
const c = generador.generarMapa(424243);
ok(c && c.huella !== a.huella, "semilla 424243 da otro mapa: " + (c && c.huella));
const s1 = generador.nuevaSemilla(), s2 = generador.nuevaSemilla(s1);
ok(s1 !== s2, "dos partidas seguidas tienen semillas distintas: " + s1 + " y " + s2);


// ----- 3 y 4. Muchas semillas -----
console.log("3. " + SEMILLAS + " semillas");
const huellas = {}, estructuras = {}, repartos = {}, conexiones = {};
let validos = 0, nulos = 0, intentosRechazados = 0, mapasConRechazo = 0;
let maxIntentos = 0, minLuces = Infinity, minCristales = Infinity;
const tiempos = [];
const motivos = {};
for (let s = 1; s <= SEMILLAS; s++) {
    const t0 = process.hrtime.bigint();
    const m = generador.generarMapa(s);
    tiempos.push(Number(process.hrtime.bigint() - t0) / 1e6);
    if (!m) { nulos++; continue; }
    validos++;
    intentosRechazados += m.intentos - 1;
    if (m.intentos > 1) mapasConRechazo++;
    maxIntentos = Math.max(maxIntentos, m.intentos);
    m.rechazos.forEach(function(lista) {
        lista.forEach(function(p) { const k = p.replace(/[0-9]+/g, "N"); motivos[k] = (motivos[k] || 0) + 1; });
    });
    huellas[m.huella] = true;
    // Solo la estructura: qué sala hay en cada sitio (con versión y espejo) y qué puertas
    const salas = m.salas.map(function(x) { return x.modulo + (x.espejo ? "*" : ""); }).join(",");
    const puertas = m.puertas.map(function(p) { return p.a + "-" + p.b + p.tipo[0]; }).sort().join(",");
    estructuras[salas + "|" + puertas] = true;
    repartos[m.salas.map(function(x) { return x.zona; }).join(",")] = true;
    conexiones[puertas] = true;
    minLuces = Math.min(minLuces, m.puntosLuz.length);
    minCristales = Math.min(minCristales, m.cristales.length);
    // Ningún mapa válido puede tener problemas al comprobarlo otra vez
    if (generador.comprobarMapa(m).length) ok(false, "semilla " + s + " pasó pero tiene problemas");
}
tiempos.sort(function(x, y) { return x - y; });
const media = tiempos.reduce(function(t, x) { return t + x; }, 0) / tiempos.length;
const cuenta = function(o) { return Object.keys(o).length; };

ok(validos === SEMILLAS, "mapas válidos: " + validos + " de " + SEMILLAS + " (sin mapa: " + nulos + ")");
console.log("        intentos rechazados por la comprobación BFS: " + intentosRechazados +
    " (en " + mapasConRechazo + " semillas; como mucho " + maxIntentos + " intentos para un mapa)");
if (cuenta(motivos)) console.log("        motivos de rechazo:", motivos);
ok(cuenta(huellas) === validos, "mapas distintos (huella): " + cuenta(huellas) + " de " + validos);
console.log("4. La estructura cambia, no solo la decoración");
ok(cuenta(estructuras) === validos, "estructuras distintas (salas + puertas): " + cuenta(estructuras));
console.log("        repartos de zonas distintos: " + cuenta(repartos) + " / conjuntos de puertas distintos: " + cuenta(conexiones));
ok(minLuces >= 24, "puntos de luz por mapa: como mínimo " + minLuces);
ok(minCristales >= 1, "cristales por mapa: como mínimo " + minCristales);
console.log("        tiempo de generación: media " + media.toFixed(1) + " ms, mediana " +
    tiempos[Math.floor(tiempos.length / 2)].toFixed(1) + " ms, máximo " + tiempos[tiempos.length - 1].toFixed(1) + " ms");


// ----- 5. La comprobación BFS detecta un mapa roto -----
console.log("5. La comprobación BFS rechaza mapas rotos");
const roto = JSON.parse(JSON.stringify(generador.generarMapa(7)));
// Tapamos con muro todas las puertas que salen de la sala 0 (esquina de la primera salida)
roto.puertas.filter(function(p) { return p.a === 0 || p.b === 0; }).forEach(function(p) {
    const cx = Math.floor(p.centro.x / C), cy = Math.floor(p.centro.y / C);
    for (let f = cy - 5; f <= cy + 5; f++) {
        roto.paso[f] = roto.paso[f].split("").map(function(v, col) { return Math.abs(col - cx) <= 5 ? "0" : v; }).join("");
    }
});
const problemas = generador.comprobarMapa(roto);
ok(problemas.length > 0, "sala de salida aislada: rechazado (" + problemas.length + " problemas, p. ej. \"" + problemas[0] + "\")");


// ----- 6. El mapa fijo sigue igual -----
console.log("6. El mapa actual no se toca");
ok(fs.readFileSync(rutaMapaFijo, "utf8") === mapaFijoAntes, "mapa-lpc.json sin cambios");


console.log(fallos === 0 ? "\nTODO CORRECTO" : "\nFALLOS: " + fallos);
process.exitCode = fallos === 0 ? 0 : 1;
