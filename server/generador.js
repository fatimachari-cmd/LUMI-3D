// ==========================================
// GENERADOR DE MAPAS ALEATORIOS (servidor)
// ==========================================
// Cada partida tiene un mapa nuevo. El mapa se monta con MÓDULOS (salas de
// 16 x 10 baldosas de 32 px) diseñados en Tiled, colocados en una cuadrícula
// de 4 x 4. Al azar se elige:
//   1. qué zona va en cada casilla (bosque, templo, cripta, galería, jardín, pasadizo)
//   2. qué versión de cada zona y si va en espejo
//   3. qué puertas se abren entre salas (un "árbol" que lo une todo + atajos)
//   4. dos puertas secretas que llevan a la sala del pasadizo
//   5. dónde pueden aparecer luces y cristales
//
// Todo sale de una SEMILLA: un número. La misma semilla da siempre el mismo
// mapa (sirve para repetir pruebas) y cada partida usa una semilla nueva.
// Solo el servidor genera el mapa; los navegadores lo reciben ya hecho.
//
// El mapa resultante tiene los mismos campos que usa server/colisiones.js
// (ancho, alto, celda, columnas, filas, paso, salidas), así que las
// colisiones funcionan con él igual que con el mapa fijo.

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const colisiones = require("./colisiones");

// ----- Medidas -----
const BALDOSA = 32;                 // px de una baldosa de Tiled
const MOD_ANCHO = 16, MOD_ALTO = 10; // baldosas de un módulo
const COLUMNAS_MOD = 4, FILAS_MOD = 4;
const CELDA = 16;                   // px de una celda de la rejilla de colisiones
const ANCHO = COLUMNAS_MOD * MOD_ANCHO * BALDOSA;   // 2048
const ALTO = FILAS_MOD * MOD_ALTO * BALDOSA;        // 1280

// Huecos de las puertas en el borde de cada módulo (en baldosas)
const PUERTA_HORIZONTAL = [6, 7, 8, 9];   // columnas de las puertas de arriba y abajo
const PUERTA_VERTICAL = [3, 4, 5, 6];     // filas de las puertas de izquierda y derecha

// ----- Reglas del reparto de zonas (16 casillas) -----
const ZONAS_A_COLOCAR = {
    templo: 2, cripta: 2, galeria: 2, jardin: 2, pasadizo: 1
};                                   // el resto de casillas: bosque
const ATAJOS = 3;                    // puertas extra además del árbol (rutas alternativas)
const PUERTAS_SECRETAS = 2;          // entradas a la sala del pasadizo
const MAX_INTENTOS = 50;             // mapas que se prueban antes de usar la reserva

// ----- Luces -----
const MAX_PUNTOS_LUZ = 40;
const MIN_PUNTOS_LUZ = 24;
const SEPARACION_LUCES = 112;        // px entre dos puntos de luz
const LEJOS_DE_SALIDAS = 160;        // px: no aparecen luces encima de donde se empieza


// ==========================================
// NÚMEROS ALEATORIOS CON SEMILLA
// ==========================================
// Math.random() no se puede repetir. Este generador (mulberry32) da siempre
// la misma serie de números para la misma semilla.
function crearAzar(semilla) {
    let a = semilla >>> 0;
    return function() {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function enteroAzar(azar, n) { return Math.floor(azar() * n); }

// Baraja una lista (Fisher-Yates) con el generador de la semilla
function barajar(azar, lista) {
    for (let i = lista.length - 1; i > 0; i--) {
        const j = enteroAzar(azar, i + 1);
        const t = lista[i]; lista[i] = lista[j]; lista[j] = t;
    }
    return lista;
}

// Semilla nueva para una partida (distinta de la anterior de esa sala)
function nuevaSemilla(anterior) {
    let semilla;
    do { semilla = crypto.randomInt(1, 2147483647); } while (semilla === anterior);
    return semilla;
}


// ==========================================
// MÓDULOS (archivos JSON exportados de Tiled)
// ==========================================
// De cada módulo se lee: su zona (propiedad "zona"), la capa "colision"
// (1 = no se puede pasar) y los puntos "centro" y "cristal".
// Los módulos del Bosque Olvidado traen además la capa "suelo" (tipo de suelo
// de cada baldosa) y la capa "decoracion" (objetos que se dibujan): se guardan
// para que mapa-partida.js pueda enviarlos a los navegadores.
function cargarModulos(carpeta) {
    const modulos = [];
    fs.readdirSync(carpeta).filter(function(f) { return f.endsWith(".json"); }).sort().forEach(function(archivo) {
        const tiled = JSON.parse(fs.readFileSync(path.join(carpeta, archivo), "utf8"));
        const zona = tiled.properties.find(function(p) { return p.name === "zona"; }).value;
        const capa = function(nombre) { return tiled.layers.find(function(l) { return l.name === nombre; }); };
        const colision = capa("colision").data;
        const solido = [];
        for (let y = 0; y < MOD_ALTO; y++) {
            solido.push([]);
            for (let x = 0; x < MOD_ANCHO; x++) solido[y].push(colision[y * MOD_ANCHO + x] !== 0);
        }
        const puntos = capa("puntos").objects;
        const decoracion = capa("decoracion");
        modulos.push({
            nombre: archivo.replace(".json", ""),
            zona: zona,
            solido: solido,
            suelo: decoracion ? capa("suelo").data : null,
            muros: decoracion ? capa("muros").data : null,
            decoracion: decoracion ? decoracion.objects : [],
            centro: puntos.find(function(o) { return o.type === "centro"; }),
            cristales: puntos.filter(function(o) { return o.type === "cristal"; })
        });
    });
    return modulos;
}

// Carpeta de módulos: "olvidado" (los del Bosque Olvidado). Para volver a los
// de prueba basta con arrancar con la variable LUMI_MODULOS=prueba.
const CARPETA_MODULOS = process.env.LUMI_MODULOS || "olvidado";
const MODULOS = cargarModulos(path.join(__dirname, "modulos", CARPETA_MODULOS));

function modulosDeZona(zona) {
    return MODULOS.filter(function(m) { return m.zona === zona; });
}


// ==========================================
// PASO 1: QUÉ ZONA VA EN CADA CASILLA
// ==========================================
// Casillas numeradas de 0 a 15: casilla = fila * 4 + columna.
function vecinas(casilla) {
    const f = Math.floor(casilla / COLUMNAS_MOD), c = casilla % COLUMNAS_MOD;
    const lista = [];
    if (f > 0) lista.push(casilla - COLUMNAS_MOD);
    if (f < FILAS_MOD - 1) lista.push(casilla + COLUMNAS_MOD);
    if (c > 0) lista.push(casilla - 1);
    if (c < COLUMNAS_MOD - 1) lista.push(casilla + 1);
    return lista;
}

const ESQUINAS = [0, COLUMNAS_MOD - 1, (FILAS_MOD - 1) * COLUMNAS_MOD, FILAS_MOD * COLUMNAS_MOD - 1];

// Reglas: las 4 esquinas son bosque (allí empiezan los jugadores) y cada
// cripta está junto a un templo (la cripta está "debajo" del templo).
function repartoValido(zonas) {
    for (let i = 0; i < zonas.length; i++) {
        if (zonas[i] === "cripta" && !vecinas(i).some(function(v) { return zonas[v] === "templo"; })) return false;
    }
    return true;
}

function repartirZonas(azar) {
    const libres = [];
    for (let i = 0; i < COLUMNAS_MOD * FILAS_MOD; i++) if (ESQUINAS.indexOf(i) === -1) libres.push(i);
    let intentos = 0;
    while (true) {
        intentos++;
        const zonas = new Array(COLUMNAS_MOD * FILAS_MOD).fill("bosque");
        const casillas = barajar(azar, libres.slice());
        let k = 0;
        Object.keys(ZONAS_A_COLOCAR).forEach(function(zona) {
            for (let n = 0; n < ZONAS_A_COLOCAR[zona]; n++) zonas[casillas[k++]] = zona;
        });
        if (repartoValido(zonas)) return { zonas: zonas, intentos: intentos };
    }
}


// ==========================================
// PASO 2: QUÉ PUERTAS SE ABREN
// ==========================================
// Primero un árbol al azar que une todas las salas (menos el pasadizo):
// así siempre se puede llegar a todas. Después algunos atajos para que haya
// rutas alternativas, y por último las puertas secretas del pasadizo.
function clavePuerta(a, b) { return Math.min(a, b) + "-" + Math.max(a, b); }

function elegirPuertas(azar, zonas) {
    const pasadizo = zonas.indexOf("pasadizo");
    const salas = [];
    for (let i = 0; i < zonas.length; i++) if (i !== pasadizo) salas.push(i);

    const puertas = [];
    const abiertas = {};
    const abrir = function(a, b, tipo) {
        abiertas[clavePuerta(a, b)] = true;
        puertas.push({ a: Math.min(a, b), b: Math.max(a, b), tipo: tipo });
    };

    // Árbol: desde una sala al azar, se va uniendo cada vez una sala nueva
    // a alguna ya unida (algoritmo de Prim con pesos al azar)
    const unidas = {};
    unidas[salas[enteroAzar(azar, salas.length)]] = true;
    let quedan = salas.length - 1;
    while (quedan > 0) {
        const candidatas = [];
        Object.keys(unidas).forEach(function(u) {
            vecinas(Number(u)).forEach(function(v) {
                if (v !== pasadizo && !unidas[v]) candidatas.push([Number(u), v]);
            });
        });
        const elegida = candidatas[enteroAzar(azar, candidatas.length)];
        abrir(elegida[0], elegida[1], "normal");
        unidas[elegida[1]] = true;
        quedan--;
    }

    // Atajos: puertas entre salas vecinas que todavía no estaban unidas
    const posibles = [];
    salas.forEach(function(a) {
        vecinas(a).forEach(function(b) {
            if (a < b && b !== pasadizo && !abiertas[clavePuerta(a, b)]) posibles.push([a, b]);
        });
    });
    barajar(azar, posibles).slice(0, ATAJOS).forEach(function(p) { abrir(p[0], p[1], "atajo"); });

    // Puertas secretas: solo por ellas se entra a la sala del pasadizo
    barajar(azar, vecinas(pasadizo)).slice(0, PUERTAS_SECRETAS).forEach(function(v) {
        abrir(pasadizo, v, "secreta");
    });

    return { puertas: puertas, abiertas: abiertas };
}


// ==========================================
// PASO 3: MONTAR LA REJILLA DE PASO
// ==========================================
// Cada baldosa de 32 px son 2 x 2 celdas de 16 px.
// Las puertas que no se abren (y las del borde del mapa) se tapan con muro.
function montarRejilla(salas, abiertas) {
    const columnas = ANCHO / CELDA, filas = ALTO / CELDA;
    const paso = [];
    for (let f = 0; f < filas; f++) paso.push(new Array(columnas).fill("0"));

    salas.forEach(function(sala, casilla) {
        const fm = Math.floor(casilla / COLUMNAS_MOD), cm = casilla % COLUMNAS_MOD;
        // ¿Está abierta la puerta hacia cada lado?
        const abierta = {
            arriba: fm > 0 && abiertas[clavePuerta(casilla, casilla - COLUMNAS_MOD)],
            abajo: fm < FILAS_MOD - 1 && abiertas[clavePuerta(casilla, casilla + COLUMNAS_MOD)],
            izquierda: cm > 0 && abiertas[clavePuerta(casilla, casilla - 1)],
            derecha: cm < COLUMNAS_MOD - 1 && abiertas[clavePuerta(casilla, casilla + 1)]
        };
        for (let y = 0; y < MOD_ALTO; y++) {
            for (let x = 0; x < MOD_ANCHO; x++) {
                const xo = sala.espejo ? MOD_ANCHO - 1 - x : x;   // en espejo se lee al revés
                let solido = sala.modulo.solido[y][xo];
                // Huecos de puerta cerrados
                if (y === 0 && !abierta.arriba && PUERTA_HORIZONTAL.indexOf(x) !== -1) solido = true;
                if (y === MOD_ALTO - 1 && !abierta.abajo && PUERTA_HORIZONTAL.indexOf(x) !== -1) solido = true;
                if (x === 0 && !abierta.izquierda && PUERTA_VERTICAL.indexOf(y) !== -1) solido = true;
                if (x === MOD_ANCHO - 1 && !abierta.derecha && PUERTA_VERTICAL.indexOf(y) !== -1) solido = true;
                if (solido) continue;
                const fc = (fm * MOD_ALTO + y) * 2, cc = (cm * MOD_ANCHO + x) * 2;
                paso[fc][cc] = paso[fc][cc + 1] = paso[fc + 1][cc] = paso[fc + 1][cc + 1] = "1";
            }
        }
    });
    return paso.map(function(fila) { return fila.join(""); });
}

// Punto de un módulo (en px dentro del módulo) pasado a px del mapa
function puntoEnMapa(casilla, sala, punto) {
    const fm = Math.floor(casilla / COLUMNAS_MOD), cm = casilla % COLUMNAS_MOD;
    const x = sala.espejo ? MOD_ANCHO * BALDOSA - punto.x : punto.x;
    return { x: cm * MOD_ANCHO * BALDOSA + x, y: fm * MOD_ALTO * BALDOSA + punto.y };
}

// Centro del hueco de una puerta entre dos casillas vecinas (en px del mapa)
function centroPuerta(a, b) {
    const fa = Math.floor(a / COLUMNAS_MOD), ca = a % COLUMNAS_MOD;
    const fb = Math.floor(b / COLUMNAS_MOD), cb = b % COLUMNAS_MOD;
    const anchoMod = MOD_ANCHO * BALDOSA, altoMod = MOD_ALTO * BALDOSA;
    if (fa === fb) return { x: Math.max(ca, cb) * anchoMod, y: fa * altoMod + altoMod / 2 };
    return { x: ca * anchoMod + anchoMod / 2, y: Math.max(fa, fb) * altoMod };
}


// ==========================================
// PASO 4: COMPROBAR QUE TODO ES ACCESIBLE (BFS)
// ==========================================
// Se recorre el mapa celda a celda (búsqueda en anchura) desde la primera
// salida, con el tamaño real del jugador. Tiene que llegar a: las otras
// salidas, el centro de las 16 salas (todas las zonas) y todas las puertas
// abiertas, incluidas las secretas. Devuelve la lista de problemas (vacía si vale).
function comprobarMapa(mapa) {
    const desdeLaPrimera = Object.assign({}, mapa, { salidas: [mapa.salidas[0]] });
    const alcanzables = colisiones.celdasAlcanzables(desdeLaPrimera);
    const llega = function(p) { return colisiones.puntoAccesible(mapa, alcanzables, p.x, p.y); };
    const problemas = [];

    mapa.salidas.forEach(function(s, i) { if (!llega(s)) problemas.push("salida " + i + " no accesible"); });
    mapa.salas.forEach(function(s) { if (!llega(s.centro)) problemas.push("sala " + s.casilla + " (" + s.zona + ") no accesible"); });
    mapa.puertas.forEach(function(p) {
        // la celda justo a cada lado del hueco tiene que ser alcanzable
        const c = p.centro;
        const lados = (p.b - p.a === 1)
            ? [{ x: c.x - CELDA * 1.5, y: c.y }, { x: c.x + CELDA * 1.5, y: c.y }]
            : [{ x: c.x, y: c.y - CELDA * 1.5 }, { x: c.x, y: c.y + CELDA * 1.5 }];
        if (!lados.every(llega)) problemas.push("puerta " + p.a + "-" + p.b + " (" + p.tipo + ") no se puede cruzar");
    });
    if (mapa.puntosLuz.length < MIN_PUNTOS_LUZ) problemas.push("solo hay " + mapa.puntosLuz.length + " puntos de luz");
    return problemas;
}


// ==========================================
// PASO 5: LUCES Y CRISTALES
// ==========================================
function elegirPuntosLuz(azar, mapa) {
    const alcanzables = colisiones.celdasAlcanzables(mapa);
    const candidatos = [];
    for (let f = 0; f < mapa.filas; f++) {
        for (let c = 0; c < mapa.columnas; c++) {
            const x = (c + 0.5) * CELDA, y = (f + 0.5) * CELDA;
            if (alcanzables[f][c] && colisiones.puedeEstar(mapa, x, y)) candidatos.push({ x: x, y: y });
        }
    }
    const puntos = [];
    barajar(azar, candidatos).forEach(function(p) {
        if (puntos.length >= MAX_PUNTOS_LUZ) return;
        if (mapa.salidas.some(function(s) { return Math.hypot(s.x - p.x, s.y - p.y) < LEJOS_DE_SALIDAS; })) return;
        if (puntos.some(function(q) { return Math.hypot(q.x - p.x, q.y - p.y) < SEPARACION_LUCES; })) return;
        // Las luces azules (3 puntos) salen en la galería y en el pasadizo
        const sala = mapa.salas[Math.floor(p.y / (MOD_ALTO * BALDOSA)) * COLUMNAS_MOD + Math.floor(p.x / (MOD_ANCHO * BALDOSA))];
        puntos.push({ x: p.x, y: p.y, especial: sala.zona === "galeria" || sala.zona === "pasadizo" });
    });
    return puntos;
}

// En cada sala de galería o pasadizo se encienden al azar algunos de sus sitios de cristal
function elegirCristales(azar, elegidas) {
    const cristales = [];
    elegidas.forEach(function(sala, casilla) {
        sala.modulo.cristales.forEach(function(k) {
            if (azar() < 0.75) cristales.push(puntoEnMapa(casilla, sala, k));
        });
    });
    return cristales;
}


// ==========================================
// HUELLA DEL MAPA
// ==========================================
// Un resumen corto de todo el mapa (FNV-1a). Dos mapas con la misma huella
// son iguales; sirve para comprobar que todos los jugadores tienen el mismo
// y que cada partida tiene uno distinto.
function calcularHuella(mapa) {
    const texto = JSON.stringify([mapa.salas, mapa.puertas, mapa.paso, mapa.puntosLuz, mapa.cristales]);
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < texto.length; i++) {
        h1 = Math.imul(h1 ^ texto.charCodeAt(i), 16777619) >>> 0;
        h2 = Math.imul(h2 ^ texto.charCodeAt(i), 2246822519) >>> 0;
    }
    return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}


// ==========================================
// GENERAR UN MAPA COMPLETO
// ==========================================
function intentarMapa(azar) {
    const reparto = repartirZonas(azar);

    // Versión de cada zona y espejo
    const elegidas = reparto.zonas.map(function(zona) {
        const opciones = modulosDeZona(zona);
        return { modulo: opciones[enteroAzar(azar, opciones.length)], espejo: azar() < 0.5 };
    });

    const conexiones = elegirPuertas(azar, reparto.zonas);

    const mapa = {
        ancho: ANCHO, alto: ALTO, celda: CELDA,
        columnas: ANCHO / CELDA, filas: ALTO / CELDA,
        rejillaModulos: { columnas: COLUMNAS_MOD, filas: FILAS_MOD, ancho: MOD_ANCHO, alto: MOD_ALTO, baldosa: BALDOSA },
        salas: elegidas.map(function(s, casilla) {
            return {
                casilla: casilla,
                zona: s.modulo.zona,
                modulo: s.modulo.nombre,
                espejo: s.espejo,
                centro: puntoEnMapa(casilla, s, s.modulo.centro)
            };
        }),
        puertas: conexiones.puertas.map(function(p) {
            return { a: p.a, b: p.b, tipo: p.tipo, centro: centroPuerta(p.a, p.b) };
        }),
        paso: montarRejilla(elegidas, conexiones.abiertas),
        salidas: ESQUINAS.map(function(c) { return puntoEnMapa(c, elegidas[c], elegidas[c].modulo.centro); })
    };
    mapa.puntosLuz = elegirPuntosLuz(azar, mapa);
    mapa.cristales = elegirCristales(azar, elegidas);
    return { mapa: mapa, intentosReparto: reparto.intentos };
}

// Genera el mapa de una semilla. Si un intento no pasa la comprobación BFS,
// se descarta y se prueba otro (con la misma serie de números, así que la
// misma semilla sigue dando el mismo resultado).
function generarMapa(semilla) {
    const inicio = Date.now();
    const azar = crearAzar(semilla);
    const rechazos = [];
    for (let intento = 1; intento <= MAX_INTENTOS; intento++) {
        const resultado = intentarMapa(azar);
        const problemas = comprobarMapa(resultado.mapa);
        if (problemas.length === 0) {
            const mapa = resultado.mapa;
            mapa.semilla = semilla;
            mapa.intentos = intento;
            mapa.rechazos = rechazos;
            mapa.huella = calcularHuella(mapa);
            mapa.msGeneracion = Date.now() - inicio;
            return mapa;
        }
        rechazos.push(problemas);
    }
    return null;   // no debería pasar: quien llama usa entonces el mapa de reserva
}


module.exports = {
    generarMapa: generarMapa,
    nuevaSemilla: nuevaSemilla,
    comprobarMapa: comprobarMapa,
    calcularHuella: calcularHuella,
    MODULOS: MODULOS
};
