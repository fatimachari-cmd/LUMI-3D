// ==========================================
// PRUEBAS DE LOS MÓDULOS DEL BOSQUE OLVIDADO (fases C3.2 y C3.3)
// ==========================================
// Ejecutar con:   node server/prueba-modulos-olvidado.js
// (opcional: número de semillas, por defecto 1000)
//
// Los módulos están en server/modulos/olvidado/ y son los que usa el juego
// (los de prueba siguen en server/modulos/prueba/ como reserva).
//
// Comprueba:
//  1. Cada módulo tiene sus capas y su zona, y 3 versiones por zona.
//  2. Cada objeto sólido de la decoración está sobre una casilla de la capa "colision".
//  3. Cada módulo conecta su centro con sus 4 puertas (también en espejo).
//  4. 1000 semillas: mapas válidos, rechazados, distintos y tiempo de generación.
//  5. La misma semilla da el mismo mapa.
//  6. Los módulos de prueba no se han modificado.

const fs = require("fs");
const path = require("path");
const colisiones = require("./colisiones");

const SEMILLAS = Number(process.argv[2]) || 1000;
const CARPETA = path.join(__dirname, "modulos", "olvidado");
let fallos = 0;
function ok(condicion, texto) {
    console.log((condicion ? "  OK    " : "  FALLO ") + texto);
    if (!condicion) fallos++;
}

delete process.env.LUMI_MODULOS;   // siempre los del Bosque Olvidado
const generador = require("./generador");
const huellaArchivo = t => require("crypto").createHash("md5").update(t).digest("hex");
const carpetaPrueba = path.join(__dirname, "modulos", "prueba");
const antesPrueba = fs.readdirSync(carpetaPrueba).map(f => huellaArchivo(fs.readFileSync(path.join(carpetaPrueba, f)))).join();


// ----- 1. Capas, zonas y versiones -----
const archivos = fs.readdirSync(CARPETA).filter(f => f.endsWith(".json"));
console.log("1. Módulos del Bosque Olvidado (" + archivos.length + ")");
const porZona = {};
const tiled = {};
archivos.forEach(function(a) {
    const t = JSON.parse(fs.readFileSync(path.join(CARPETA, a), "utf8"));
    tiled[a] = t;
    const capas = t.layers.map(l => l.name).join(",");
    const zona = (t.properties.find(p => p.name === "zona") || {}).value;
    porZona[zona] = (porZona[zona] || 0) + 1;
    ok(capas === "suelo,muros,decoracion,colision,puntos" && t.width === 16 && t.height === 10,
        a + ": capas " + capas + ", 16 x 10");
});
ok(["bosque", "templo", "cripta", "galeria", "jardin", "pasadizo"].every(z => porZona[z] === 3),
    "3 versiones de cada una de las 6 zonas: " + JSON.stringify(porZona));
ok(generador.MODULOS.length === 18, "el generador carga los 18 módulos");


// ----- 2. Objetos sólidos sobre casillas sólidas -----
console.log("2. Objetos sólidos sobre la capa de colisión");
archivos.forEach(function(a) {
    const t = tiled[a];
    const colision = t.layers.find(l => l.name === "colision").data;
    const solidos = t.layers.find(l => l.name === "decoracion").objects.filter(o => o.type === "solido");
    const mal = solidos.filter(function(o) {
        // la base del objeto (justo encima de su borde inferior) tiene que caer en una casilla sólida
        const x = Math.floor((o.x - 1) / 32), x2 = Math.floor(o.x / 32), y = Math.floor((o.y - 1) / 32);
        return !(colision[y * 16 + x] || colision[y * 16 + x2]);
    });
    ok(mal.length === 0, a + ": " + solidos.length + " objetos sólidos" + (mal.length ? ", mal: " + mal.map(o => o.name).join(" ") : ""));
});


// ----- 3. Cada módulo por separado (centro -> 4 puertas), también en espejo -----
console.log("3. Cada módulo conecta su centro con sus 4 puertas");
const B = 32, C = 16;
generador.MODULOS.forEach(function(mod) {
    [false, true].forEach(function(espejo) {
        const M = 2;
        const columnas = (16 + 2 * M) * 2, filas = (10 + 2 * M) * 2;
        const paso = [];
        for (let f = 0; f < filas; f++) {
            let fila = "";
            for (let c = 0; c < columnas; c++) {
                const x = Math.floor(c / 2) - M, y = Math.floor(f / 2) - M;
                const dentro = x >= 0 && x < 16 && y >= 0 && y < 10;
                fila += dentro && mod.solido[y][espejo ? 15 - x : x] ? "0" : "1";
            }
            paso.push(fila);
        }
        const centro = { x: M * B + (espejo ? 16 * B - mod.centro.x : mod.centro.x), y: M * B + mod.centro.y };
        const mapa = { ancho: columnas * C, alto: filas * C, celda: C, columnas, filas, paso, salidas: [centro] };
        const alcanzables = colisiones.celdasAlcanzables(mapa);
        const fuera = { arriba: { x: (M + 8) * B, y: B }, abajo: { x: (M + 8) * B, y: (M + 10) * B + B },
            izquierda: { x: B, y: (M + 5) * B }, derecha: { x: (M + 16) * B + B, y: (M + 5) * B } };
        const sinLlegar = Object.keys(fuera).filter(k => !colisiones.puntoAccesible(mapa, alcanzables, fuera[k].x, fuera[k].y));
        ok(sinLlegar.length === 0, mod.nombre + (espejo ? " (espejo)" : "") + (sinLlegar.length ? ": no llega a " + sinLlegar.join(", ") : ""));
    });
});


// ----- 4 y 5. Muchas semillas -----
console.log("4. " + SEMILLAS + " semillas");
let validos = 0, conRechazos = 0, rechazosTotales = 0, maxMs = 0, sumaMs = 0;
const huellas = new Set(), estructuras = new Set(), usoModulos = {};
for (let s = 1; s <= SEMILLAS; s++) {
    const inicio = process.hrtime.bigint();
    const mapa = generador.generarMapa(s);
    const ms = Number(process.hrtime.bigint() - inicio) / 1e6;
    sumaMs += ms; if (ms > maxMs) maxMs = ms;
    if (!mapa) continue;
    validos++;
    if (mapa.intentos > 1) conRechazos++;
    rechazosTotales += mapa.intentos - 1;
    huellas.add(mapa.huella);
    estructuras.add(JSON.stringify([mapa.salas.map(x => x.modulo + (x.espejo ? "*" : "")), mapa.puertas]));
    mapa.salas.forEach(x => { usoModulos[x.modulo] = (usoModulos[x.modulo] || 0) + 1; });
}
ok(validos === SEMILLAS, "mapas válidos: " + validos + " de " + SEMILLAS);
console.log("        intentos descartados por la BFS: " + rechazosTotales + " (en " + conRechazos + " semillas)");
ok(huellas.size === validos, "mapas distintos: " + huellas.size);
ok(estructuras.size === validos, "estructuras distintas (salas + puertas): " + estructuras.size);
console.log("        tiempo de generación: media " + (sumaMs / SEMILLAS).toFixed(1) + " ms, máximo " + maxMs.toFixed(1) + " ms");
ok(Object.keys(usoModulos).length === 18, "se usan los 18 módulos: " + Object.keys(usoModulos).length);

const a1 = generador.generarMapa(12345), a2 = generador.generarMapa(12345);
ok(a1.huella === a2.huella && JSON.stringify(a1.paso) === JSON.stringify(a2.paso), "5. la semilla 12345 da dos veces el mismo mapa");


// ----- 6. Nada del juego cambia -----
const despuesPrueba = fs.readdirSync(carpetaPrueba).map(f => huellaArchivo(fs.readFileSync(path.join(carpetaPrueba, f)))).join();
ok(despuesPrueba === antesPrueba, "6. los módulos de prueba no se han modificado");

console.log(fallos ? "\nHAY " + fallos + " FALLOS" : "\nTODO CORRECTO");
process.exitCode = fallos ? 1 : 0;
