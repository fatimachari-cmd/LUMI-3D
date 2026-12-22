// ==========================================
// MAPA DE LA PARTIDA (fase C2)
// ==========================================
// Convierte el mapa que crea generador.js en el mapa con el que se juega
// y que se envía a los navegadores para dibujarlo.
//
// - El servidor lo usa para las colisiones ("paso"), las salidas y las luces.
// - El navegador lo dibuja: el suelo y las paredes salen de "baldosas"
//   (una letra por baldosa de 32 px) y los objetos (cristales, plantas...)
//   de "objetos" y "detalles". Como todo lo decide el servidor, todos los
//   jugadores ven exactamente lo mismo.
//
// Los gráficos son las hojas LPC que ya usa el juego (public/assets/img/lpc/,
// créditos en CREDITS.md). No se modifica mapa-lpc.json: solo se copia su
// lista de hojas y sprites y se añaden algunos recortes nuevos.

const MAPA_FIJO = require("./mapa");
const generador = require("./generador");

// Letra de cada zona en "baldosas" (minúscula = suelo, mayúscula = pared)
const LETRA_ZONA = {
    bosque: "b", templo: "t", cripta: "c", galeria: "g", jardin: "j", pasadizo: "p"
};

// Recortes nuevos de las hojas LPC: [hoja, x, y, ancho, alto]
const SPRITES_NUEVOS = {
    cristalAlto: ["ruinas", 320, 320, 32, 62],
    cristalDoble: ["ruinas", 288, 320, 32, 30],
    cristalPequeno: ["ruinas", 288, 350, 32, 30]
};

// Decoración plana del suelo de cada zona (se elige al azar con la semilla)
const DETALLES_ZONA = {
    bosque: ["hierba1", "hierba2", "helecho1", "helecho3", "setaRoja", "setaOcre", "tocon1"],
    jardin: ["florRosa", "floresLila", "floresAzul", "florRoja", "hierbaAlta", "helecho5"],
    templo: ["piedras"],
    cripta: [],
    galeria: ["piedras"],
    pasadizo: []
};
const DETALLES_POR_SALA = 7;

// ----- Bosque Olvidado (fase C3) -----
// Recortes que usa la capa "decoracion" de los módulos: [hoja, x, y, ancho, alto].
// Llevan el prefijo "o_" para no mezclarse con los del mapa fijo.
const SPRITES_OLVIDADO = {
    o_monje: ["ruinas", 544, 224, 32, 64], o_obelisco: ["ruinas", 576, 224, 32, 64], o_gargola: ["ruinas", 480, 288, 64, 64],
    o_caballero: ["ruinas", 704, 128, 32, 64], o_columnaRota: ["ruinas", 576, 320, 32, 64], o_estatuaPeq: ["ruinas", 512, 352, 32, 32],
    o_estatuaMusgo: ["ruinas", 544, 352, 32, 32], o_lapida: ["ruinas", 640, 416, 96, 64], o_ataud: ["ruinas", 704, 64, 32, 64],
    o_huesos: ["ruinas", 736, 64, 32, 32], o_casco: ["ruinas", 736, 96, 32, 32], o_rejas: ["ruinas", 576, 288, 32, 32],
    o_cristalAlto: ["ruinas", 320, 320, 32, 64], o_cristal1: ["ruinas", 288, 320, 32, 32], o_cristal2: ["ruinas", 288, 352, 32, 32],
    o_cajaRocas: ["ruinas", 384, 352, 32, 32], o_raices: ["ruinas", 448, 352, 32, 32], o_escombroR: ["ruinas", 480, 352, 32, 32],
    o_circuloMagico: ["ruinas", 544, 288, 32, 32], o_escalera: ["ruinas", 384, 160, 32, 64], o_banco: ["ruinas", 544, 432, 96, 48],
    o_columna: ["ruinas", 496, 400, 32, 80], o_grieta: ["ruinas", 256, 320, 32, 32],
    o_roca1: ["rocas", 1, 449, 63, 63], o_roca4: ["rocas", 67, 326, 56, 56], o_roca5: ["rocas", 132, 326, 58, 57],
    o_rocaCumulo: ["rocas", 651, 426, 105, 77], o_rocaPlana: ["rocas", 0, 267, 62, 45], o_piedras: ["rocas", 449, 452, 63, 28],
    o_escombro: ["rocas", 324, 387, 27, 27], o_pilar2: ["rocas", 585, 256, 49, 53],
    o_arbusto2: ["plantas", 256, 708, 59, 50], o_arbusto4: ["plantas", 225, 834, 62, 59], o_helecho1: ["plantas", 352, 292, 31, 26],
    o_helecho6: ["plantas", 352, 390, 32, 24], o_hierba1: ["plantas", 9, 330, 17, 19], o_hierba2: ["plantas", 71, 358, 16, 21],
    o_hierbaAlta: ["bosque", 37, 105, 21, 18], o_florRosa: ["plantas", 416, 292, 32, 25], o_floresLila: ["plantas", 196, 197, 27, 22],
    o_floresAzul: ["plantas", 228, 199, 27, 22], o_florPeq: ["plantas", 203, 163, 18, 16], o_setaLila: ["plantas", 1, 705, 28, 29],
    o_setaRoja: ["plantas", 66, 705, 28, 29], o_troncoHueco: ["plantas", 0, 864, 103, 77], o_troncoMusgo: ["plantas", 132, 878, 51, 18],
    o_rama: ["plantas", 138, 900, 43, 25], o_telarana: ["bosque", 386, 132, 60, 60]
};
// Árboles (trees-green = "arboles", trees-pale = "arbolesClaros"): [x, y, ancho, alto]
const ARBOLES_OLVIDADO = {
    med: [[0, 102, 63, 117], [64, 96, 64, 128], [128, 104, 95, 118], [231, 104, 83, 106], [320, 102, 96, 122],
          [66, 230, 88, 120], [164, 224, 89, 128], [264, 224, 107, 128], [485, 226, 89, 126], [709, 224, 120, 128]],
    gra: [[681, 354, 172, 158], [864, 354, 160, 156], [0, 535, 150, 169], [301, 512, 165, 188], [491, 515, 170, 189]],
    abeto: [[8, 232, 50, 111], [0, 356, 62, 145], [64, 356, 63, 149]]
};
Object.keys(ARBOLES_OLVIDADO).forEach(function(tipo) {
    ARBOLES_OLVIDADO[tipo].forEach(function(r, i) {
        SPRITES_OLVIDADO["o_arbol_verde_" + tipo + i] = ["arboles"].concat(r);
        SPRITES_OLVIDADO["o_arbol_claro_" + tipo + i] = ["arbolesClaros"].concat(r);
    });
});
const LETRA_SUELO = { 1: ".", 2: "d", 3: "g", 4: "k", 5: "s", 6: "~" };

// Lee la capa "decoracion" de cada sala y la pasa a coordenadas del mapa.
// En espejo, la x se refleja y los dibujos se voltean.
function decoracionOlvidado(generado, anchoSala, altoSala, columnasSalas) {
    const objetos = [], detalles = [], antorchas = [], brillos = [];
    generado.salas.forEach(function(sala) {
        const modulo = generador.MODULOS.find(function(m) { return m.nombre === sala.modulo; });
        if (!modulo || !modulo.decoracion.length) return;
        const x0 = (sala.casilla % columnasSalas) * anchoSala;
        const y0 = Math.floor(sala.casilla / columnasSalas) * altoSala;
        modulo.decoracion.forEach(function(o) {
            const p = {};
            (o.properties || []).forEach(function(q) { p[q.name] = q.value; });
            const x = x0 + (sala.espejo ? anchoSala - o.x : o.x), y = y0 + o.y;
            const volteado = (sala.espejo ? !p.volt : !!p.volt) ? 1 : 0;
            if (o.type === "antorcha") { antorchas.push([x, y]); return; }
            let nombre = "o_" + o.name;
            if (o.name === "arbol") {
                const lista = ARBOLES_OLVIDADO[p.tipo];
                nombre = "o_arbol_" + p.hoja + "_" + p.tipo + (o.id % lista.length);
            }
            if (!SPRITES_OLVIDADO[nombre]) return;
            if (o.type === "plano") { detalles.push([nombre, x, y, p.esc || 1, volteado, p.alfa || 1]); return; }
            objetos.push([nombre, x, y, p.esc || 1, volteado]);
            if (p.brillo) brillos.push([x, y - 18]);
        });
    });
    return { objetos: objetos, detalles: detalles, antorchas: antorchas, brillos: brillos };
}


// Números aleatorios repetibles (los mismos que usa el generador)
function crearAleatorio(semilla) {
    let a = semilla >>> 0;
    return function() {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Devuelve el mapa listo para jugar y dibujar a partir del mapa generado
function prepararMapa(generado) {
    const aleatorio = crearAleatorio(generado.semilla ^ 0x5EED);
    const columnasBaldosa = generado.ancho / 32;
    const filasBaldosa = generado.alto / 32;
    const rejilla = generado.rejillaModulos;      // 4 x 4 salas
    const anchoSala = generado.ancho / rejilla.columnas;
    const altoSala = generado.alto / rejilla.filas;

    function salaDe(x, y) {
        const c = Math.min(rejilla.columnas - 1, Math.floor(x / anchoSala));
        const f = Math.min(rejilla.filas - 1, Math.floor(y / altoSala));
        return generado.salas[f * rejilla.columnas + c];
    }

    // Baldosas: zona de cada baldosa y si es pared (mayúscula) o suelo (minúscula).
    // Los módulos tienen paredes de baldosa entera, así que basta mirar la
    // primera celda de 16 px de cada baldosa.
    const baldosas = [];
    for (let f = 0; f < filasBaldosa; f++) {
        let fila = "";
        for (let c = 0; c < columnasBaldosa; c++) {
            const sala = salaDe(c * 32 + 16, f * 32 + 16);
            const letra = LETRA_ZONA[sala.zona];
            const libre = generado.paso[f * 2][c * 2] === "1";
            let pared = !libre;
            // Módulos del Bosque Olvidado: el agua y los objetos también bloquean el paso,
            // pero no son pared. Es pared lo que marca la capa "muros" del módulo y
            // los huecos de puerta que el generador ha cerrado.
            const modulo = generador.MODULOS.find(function(m) { return m.nombre === sala.modulo; });
            if (modulo && modulo.muros) {
                const mx = c % rejilla.ancho, my = f % rejilla.alto;
                const xo = sala.espejo ? rejilla.ancho - 1 - mx : mx;
                pared = modulo.muros[my * rejilla.ancho + xo] !== 0 || (!libre && !modulo.solido[my][xo]);
            }
            fila += pared ? letra.toUpperCase() : letra;
        }
        baldosas.push(fila);
    }

    // Tipo de suelo de cada baldosa (capa "suelo" de los módulos del Bosque
    // Olvidado): . suelo de la zona, d tierra, g hierba, k adoquín, s losa, ~ agua
    const terreno = [];
    for (let f = 0; f < filasBaldosa; f++) {
        let fila = "";
        for (let c = 0; c < columnasBaldosa; c++) {
            const sala = salaDe(c * 32 + 16, f * 32 + 16);
            const modulo = generador.MODULOS.find(function(m) { return m.nombre === sala.modulo; });
            const mx = c % rejilla.ancho, my = f % rejilla.alto;
            const i = my * rejilla.ancho + (sala.espejo ? rejilla.ancho - 1 - mx : mx);
            fila += modulo && modulo.suelo ? LETRA_SUELO[modulo.suelo[i]] || "." : ".";
        }
        terreno.push(fila);
    }
    const olvidado = decoracionOlvidado(generado, anchoSala, altoSala, rejilla.columnas);

    // Cristales: objetos que se ordenan con los jugadores (por su base)
    const tipos = ["cristalAlto", "cristalDoble", "cristalPequeno"];
    const objetos = generado.cristales.map(function(k) {
        return [tipos[Math.floor(aleatorio() * tipos.length)], k.x, k.y + 14, 1, aleatorio() < 0.5 ? 1 : 0];
    });
    olvidado.objetos.forEach(function(o) { objetos.push(o); });
    objetos.sort(function(a, b) { return a[2] - b[2]; });

    // Detalles planos del suelo, en baldosas libres y lejos de las luces
    const detalles = [];
    generado.salas.forEach(function(sala) {
        const lista = DETALLES_ZONA[sala.zona];
        if (!lista.length) return;
        // Los módulos del Bosque Olvidado ya traen su propia decoración
        const modulo = generador.MODULOS.find(function(m) { return m.nombre === sala.modulo; });
        if (modulo && modulo.decoracion.length) return;
        const x0 = (sala.casilla % rejilla.columnas) * anchoSala;
        const y0 = Math.floor(sala.casilla / rejilla.columnas) * altoSala;
        for (let i = 0; i < DETALLES_POR_SALA; i++) {
            const c = Math.floor((x0 + aleatorio() * anchoSala) / 32);
            const f = Math.floor((y0 + aleatorio() * altoSala) / 32);
            if (baldosas[f][c] !== LETRA_ZONA[sala.zona]) continue;
            const x = c * 32 + 16, y = f * 32 + 28;
            const cercaDeLuz = generado.puntosLuz.some(function(p) { return Math.hypot(p.x - x, p.y - y) < 40; });
            if (!cercaDeLuz) detalles.push([lista[Math.floor(aleatorio() * lista.length)], x, y]);
        }
    });

    // Telarañas en las puertas secretas: una pista para encontrarlas
    const telaranas = generado.puertas.filter(function(p) { return p.tipo === "secreta"; })
        .map(function(p) { return { x: p.centro.x, y: p.centro.y - 30 }; });

    const sinAgua = [];
    for (let f = 0; f < generado.filas; f++) sinAgua.push("0".repeat(generado.columnas));

    return {
        generado: true,
        semilla: generado.semilla,
        huella: generado.huella,
        ancho: generado.ancho,
        alto: generado.alto,
        celda: generado.celda,
        columnas: generado.columnas,
        filas: generado.filas,
        rejillaModulos: generado.rejillaModulos,
        salas: generado.salas,
        puertas: generado.puertas,
        paso: generado.paso,
        salidas: generado.salidas,
        puntosLuz: generado.puntosLuz,
        cristales: generado.cristales,
        baldosas: baldosas,
        hojas: MAPA_FIJO.hojas,
        sprites: Object.assign({}, MAPA_FIJO.sprites, SPRITES_NUEVOS, SPRITES_OLVIDADO),
        terreno: terreno,
        antorchas: olvidado.antorchas,
        brillos: olvidado.brillos,
        suelo: { agua: sinAgua },
        objetos: objetos,
        detalles: detalles.concat(olvidado.detalles),
        telaranas: telaranas,
        puentes: [],
        niebla: []
    };
}

module.exports = { prepararMapa: prepararMapa };
