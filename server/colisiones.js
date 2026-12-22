// ==========================================
// COLISIONES (servidor)
// ==========================================
// El mapa trae la cuadrícula "paso": filas de texto con "1" donde se puede
// andar y "0" donde no (árboles, rocas, agua, bosque cerrado...).
// Cada celda mide mapa.celda píxeles (16).
// El jugador es un círculo: miramos el centro y 8 puntos de su borde.

const RADIO_JUGADOR = 12;

// 8 direcciones alrededor del centro (se calculan una sola vez)
const BORDE = [];
for (let i = 0; i < 8; i++) {
    const angulo = i * Math.PI / 4;
    BORDE.push({ x: Math.cos(angulo), y: Math.sin(angulo) });
}


// ¿Ese punto del mapa es una celda por la que se puede andar?
function celdaLibre(mapa, x, y) {
    if (x < 0 || y < 0 || x >= mapa.ancho || y >= mapa.alto) return false;
    const columna = Math.floor(x / mapa.celda);
    const fila = Math.floor(y / mapa.celda);
    return mapa.paso[fila][columna] === "1";
}

// ¿Cabe el jugador entero (su círculo) en la posición (x, y)?
function puedeEstar(mapa, x, y) {
    if (!celdaLibre(mapa, x, y)) return false;
    for (let i = 0; i < BORDE.length; i++) {
        if (!celdaLibre(mapa, x + BORDE[i].x * RADIO_JUGADOR, y + BORDE[i].y * RADIO_JUGADOR)) {
            return false;
        }
    }
    return true;
}

// Mueve al jugador (dx, dy) si puede. Se prueba cada eje por separado:
// así, al chocar en diagonal contra una pared, se desliza por ella.
function mover(mapa, jugador, dx, dy) {
    if (dx !== 0 && puedeEstar(mapa, jugador.x + dx, jugador.y)) {
        jugador.x += dx;
    }
    if (dy !== 0 && puedeEstar(mapa, jugador.x, jugador.y + dy)) {
        jugador.y += dy;
    }
}

// Celdas a las que se puede llegar andando desde alguna salida.
// Devuelve una tabla [fila][columna] con true/false.
// Sirve para no poner luces en rincones cerrados.
function celdasAlcanzables(mapa) {
    const visto = [];
    for (let f = 0; f < mapa.filas; f++) visto.push(new Array(mapa.columnas).fill(false));

    const centro = function(c) { return (c + 0.5) * mapa.celda; };
    const cola = [];
    mapa.salidas.forEach(function(s) {
        const c = Math.floor(s.x / mapa.celda), f = Math.floor(s.y / mapa.celda);
        if (!visto[f][c]) { visto[f][c] = true; cola.push([c, f]); }
    });

    for (let i = 0; i < cola.length; i++) {
        const c = cola[i][0], f = cola[i][1];
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function(m) {
            const c2 = c + m[0], f2 = f + m[1];
            if (c2 < 0 || f2 < 0 || c2 >= mapa.columnas || f2 >= mapa.filas || visto[f2][c2]) return;
            if (!puedeEstar(mapa, centro(c2), centro(f2))) return;
            visto[f2][c2] = true;
            cola.push([c2, f2]);
        });
    }
    return visto;
}

// ¿Un punto (una luz) es accesible? Tiene que caber un jugador en él
// y tiene que estar en una celda a la que se llega desde las salidas.
function puntoAccesible(mapa, alcanzables, x, y) {
    if (!puedeEstar(mapa, x, y)) return false;
    return alcanzables[Math.floor(y / mapa.celda)][Math.floor(x / mapa.celda)];
}


module.exports = {
    RADIO_JUGADOR: RADIO_JUGADOR,
    puedeEstar: puedeEstar,
    mover: mover,
    celdasAlcanzables: celdasAlcanzables,
    puntoAccesible: puntoAccesible
};
