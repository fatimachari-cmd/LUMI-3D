// ==========================================
// DIBUJO DEL MAPA GENERADO (fases C2 y C3)
// ==========================================
// El servidor crea un mapa nuevo en cada partida (server/generador.js) con
// los módulos del Bosque Olvidado y lo envía en "partidaIniciada". Este
// archivo dibuja su suelo y sus paredes en el canvas del fondo; juego.js
// dibuja encima los objetos, los jugadores y las luces igual que antes.
//
// mapa.baldosas tiene una letra por baldosa de 32 px con la zona:
//   b bosque, t templo, c cripta, g galería, j jardín, p pasadizo
//   minúscula = suelo, mayúscula = pared.
// mapa.terreno tiene, por baldosa, el tipo de suelo que se dibuja encima:
//   . suelo de la zona, d tierra, g hierba, k adoquín, s losa, ~ agua
// Las texturas son recortes de las hojas LPC que ya se cargan (hojas.*).
// Los colores de cada zona salen de copias filtradas en memoria: las hojas
// originales no se modifican.
// Usa: mapa, hojas (juego.js). Se carga después de juego.js.

const BALDOSA = 32;

// Aspecto de cada zona:
//   suelo: baldosas base [hoja, columna, fila] (en baldosas de 32 px)
//   tinte: color de ambiente que se pone encima del suelo de la sala
const ZONAS_DIBUJO = {
    b: { suelo: [["terreno", 0, 12], ["terreno", 1, 12], ["terreno", 2, 12]], tinte: "rgba(255,190,90,0.10)" },
    t: { suelo: [["ruinasCalida", 8, 7]], tinte: "rgba(255,170,80,0.12)" },
    c: { suelo: [["ruinas", 9, 8], ["ruinas", 11, 7]], tinte: "rgba(60,40,110,0.30)" },
    g: { suelo: [["ruinasAzul", 1, 9]], tinte: "rgba(20,60,140,0.30)" },
    j: { suelo: [["terreno", 3, 12], ["terreno", 4, 12], ["terreno", 5, 12]], tinte: "rgba(170,230,120,0.08)" },
    p: { suelo: [["ruinasOscura", 1, 9], ["ruinasOscura", 1, 9], ["ruinasOscura", 1, 9], ["ruinasOscura", 1, 9], ["ruinasOscura", 9, 8]],
         tinte: "rgba(30,20,50,0.18)" }
};

// Copias filtradas de las hojas (una sola vez)
function prepararHojasOlvidado() {
    if (hojas.ruinasCalida) return;
    function filtrada(img, filtro) {
        const c = document.createElement("canvas");
        c.width = img.width; c.height = img.height;
        const g = c.getContext("2d");
        g.filter = filtro;
        g.drawImage(img, 0, 0);
        return c;
    }
    hojas.ruinasCalida = filtrada(hojas.ruinas, "sepia(0.45) saturate(1.2) brightness(1.02)");
    hojas.ruinasAzul = filtrada(hojas.ruinas, "hue-rotate(15deg) saturate(0.6) brightness(0.72)");
    hojas.ruinasOscura = filtrada(hojas.ruinas, "saturate(0.45) brightness(0.68)");
    hojas.bosqueOscuro = filtrada(hojas.bosque, "brightness(0.8) saturate(1.1)");
}

// ----- Consultas sobre la rejilla de baldosas -----
function letraBaldosa(c, f) {
    if (f < 0 || f >= mapa.baldosas.length || c < 0 || c >= mapa.baldosas[0].length) return "B";
    return mapa.baldosas[f][c];
}
function esPared(letra) {
    return letra === letra.toUpperCase();
}
function zonaDe(c, f) {
    return letraBaldosa(c, f).toLowerCase();
}
function terrenoDe(c, f) {
    if (esPared(letraBaldosa(c, f))) return "#";
    return mapa.terreno ? mapa.terreno[f][c] : ".";
}
// ¿La baldosa (c, f) es de la zona indicada y tiene uno de esos suelos?
function es(c, f, zona, letras) {
    if (f < 0 || f >= mapa.baldosas.length || c < 0 || c >= mapa.baldosas[0].length) return letras.indexOf("#") !== -1;
    if (letras.indexOf("#") === -1 && zonaDe(c, f) !== zona) return false;
    return letras.indexOf(terrenoDe(c, f)) !== -1;
}

function baldosa(destino, hoja, col, fila, c, f) {
    destino.drawImage(hojas[hoja], col * BALDOSA, fila * BALDOSA, BALDOSA, BALDOSA, c * BALDOSA, f * BALDOSA, BALDOSA, BALDOSA);
}

// Bordes automáticos: bloque LPC de 3 x 3 baldosas (como los "terrenos" de Tiled).
// bx, by: esquina del bloque en la hoja; centros: variantes para el interior.
function bordes(destino, zona, hoja, bx, by, letras, centros) {
    for (let f = 0; f < mapa.baldosas.length; f++) for (let c = 0; c < mapa.baldosas[0].length; c++) {
        if (zonaDe(c, f) !== zona || !es(c, f, zona, letras)) continue;
        const n = es(c, f - 1, zona, letras), s = es(c, f + 1, zona, letras);
        const o = es(c - 1, f, zona, letras), e = es(c + 1, f, zona, letras);
        let col = 1, fila = 3;
        if (!n) fila = 2; else if (!s) fila = 4;
        if (!o) col = 0; else if (!e) col = 2;
        if (col === 1 && fila === 3 && centros) {
            const v = centros[(c * 7 + f * 13) % centros.length];
            baldosa(destino, hoja, v[0], v[1], c, f);
        } else {
            baldosa(destino, hoja, bx + col, by + fila, c, f);
        }
    }
}

// Paredes de piedra vistas desde arriba: techo con borde y cara de ladrillo hacia el suelo
function murosPiedra(destino, zona, hoja, cara1, cara2, techo) {
    const pared = function(c, f) { return esPared(letraBaldosa(c, f)); };
    const esCara = function(c, f) { return pared(c, f) && (!pared(c, f + 1) || !pared(c, f + 2)); };
    for (let f = 0; f < mapa.baldosas.length; f++) for (let c = 0; c < mapa.baldosas[0].length; c++) {
        if (!pared(c, f) || zonaDe(c, f) !== zona) continue;
        if (!pared(c, f + 1)) { baldosa(destino, hoja, cara2.cols[c % cara2.cols.length], cara2.fila, c, f); continue; }
        if (!pared(c, f + 2)) { baldosa(destino, hoja, cara1.cols[c % cara1.cols.length], cara1.fila, c, f); continue; }
        const v = function(cc, ff) { return pared(cc, ff) && !esCara(cc, ff); };
        const n = v(c, f - 1), s = v(c, f + 1), o = v(c - 1, f), e = v(c + 1, f);
        let col = 1, fila = 1;
        if (!n) fila = 0; else if (!s) fila = 2;
        if (!o) col = 0; else if (!e) col = 2;
        baldosa(destino, techo[2], techo[0] + col, techo[1] + fila, c, f);
    }
}

// Paredes de vegetación: textura de copas de 64 x 64 que sigue la posición en el mundo
function murosCopas(destino, zona, hoja, sx, sy) {
    for (let f = 0; f < mapa.baldosas.length; f++) for (let c = 0; c < mapa.baldosas[0].length; c++) {
        if (!esPared(letraBaldosa(c, f)) || zonaDe(c, f) !== zona) continue;
        const x = c * BALDOSA, y = f * BALDOSA;
        destino.drawImage(hojas[hoja], sx + (x % 64), sy + (y % 64), BALDOSA, BALDOSA, x, y, BALDOSA, BALDOSA);
    }
}

// Dibuja suelo y paredes de todo el mapa en "destino" (el canvas del fondo)
function dibujarBaldosasGeneradas(destino) {
    prepararHojasOlvidado();
    const filas = mapa.baldosas.length, columnas = mapa.baldosas[0].length;

    // 1. Suelo base de la zona en todas las baldosas
    for (let f = 0; f < filas; f++) for (let c = 0; c < columnas; c++) {
        const z = ZONAS_DIBUJO[zonaDe(c, f)];
        const s = z.suelo[(c * 7 + f * 13) % z.suelo.length];
        baldosa(destino, s[0], s[1], s[2], c, f);
    }

    // 2. Suelos con bordes automáticos (caminos, adoquines, hierba, agua)
    bordes(destino, "b", "terreno", 3, 0, "d", [[4, 3], [4, 5]]);
    bordes(destino, "b", "terreno", 0, 14, "~", null);
    bordes(destino, "t", "terreno", 15, 21, "ks", null);
    bordes(destino, "t", "terreno", 0, 7, "g", null);
    bordes(destino, "j", "terreno", 24, 21, "k~", null);
    bordes(destino, "j", "terreno", 0, 14, "~", null);
    bordes(destino, "j", "terreno", 0, 7, "g", null);
    bordes(destino, "g", "terreno", 3, 14, "~", null);
    // Cripta: pasillo de losas oscuras en cruz en cada sala
    const r = mapa.rejillaModulos;
    for (let f = 0; f < filas; f++) for (let c = 0; c < columnas; c++) {
        if (zonaDe(c, f) !== "c" || terrenoDe(c, f) === "#") continue;
        const mx = c % r.ancho, my = f % r.alto;
        if ((mx >= 6 && mx <= 9) || (my >= 3 && my <= 6)) baldosa(destino, "ruinas", 12, 7, c, f);
    }

    // 3. Paredes de cada zona
    murosCopas(destino, "b", "bosqueOscuro", 64, 192);
    murosCopas(destino, "j", "bosque", 0, 320);
    murosPiedra(destino, "t", "ruinasCalida", { cols: [2, 3, 4], fila: 8 }, { cols: [2, 3, 4], fila: 9 }, [19, 10, "ruinasCalida"]);
    murosPiedra(destino, "c", "ruinas", { cols: [20, 21], fila: 8 }, { cols: [20, 21], fila: 9 }, [19, 10, "ruinas"]);
    murosPiedra(destino, "p", "ruinasOscura", { cols: [2, 3, 4], fila: 8 }, { cols: [2, 3, 4], fila: 9 }, [19, 10, "ruinasOscura"]);
    // Galería: masa de roca oscura con borde irregular
    destino.fillStyle = "#0d1222";
    for (let f = 0; f < filas; f++) for (let c = 0; c < columnas; c++)
        if (zonaDe(c, f) === "g" && esPared(letraBaldosa(c, f))) destino.fillRect(c * BALDOSA, f * BALDOSA, BALDOSA, BALDOSA);
    bordes(destino, "g", "terreno", 24, 0, "#", null);

    // 4. Sombra suave al pie de las paredes: separa bien lo que se puede pisar
    destino.fillStyle = "rgba(5, 6, 14, 0.30)";
    for (let f = 1; f < filas; f++) for (let c = 0; c < columnas; c++)
        if (!esPared(letraBaldosa(c, f)) && esPared(letraBaldosa(c, f - 1))) destino.fillRect(c * BALDOSA, f * BALDOSA, BALDOSA, 8);

    // 5. Color de ambiente de cada sala
    const anchoSala = r.ancho * BALDOSA, altoSala = r.alto * BALDOSA;
    mapa.salas.forEach(function(sala) {
        const x = (sala.casilla % r.columnas) * anchoSala, y = Math.floor(sala.casilla / r.columnas) * altoSala;
        destino.fillStyle = ZONAS_DIBUJO[zonaDe(x / BALDOSA, y / BALDOSA)].tinte;
        destino.fillRect(x, y, anchoSala, altoSala);
    });
}

// Antorchas de pared (dibujadas con código) y brillo de antorchas y cristales.
// Se dibujan en el fondo, después de la decoración plana.
function dibujarLucesGeneradas(destino) {
    function halo(x, y, radio, color, alfa) {
        const g = destino.createRadialGradient(x, y, 0, x, y, radio);
        g.addColorStop(0, "rgba(" + color + "," + alfa + ")");
        g.addColorStop(1, "rgba(" + color + ",0)");
        destino.fillStyle = g;
        destino.fillRect(x - radio, y - radio, radio * 2, radio * 2);
    }
    (mapa.antorchas || []).forEach(function(a) {
        const x = a[0], y = a[1];
        destino.fillStyle = "#1c140e"; destino.fillRect(x - 2, y - 2, 4, 12);
        destino.fillStyle = "#6b5236"; destino.fillRect(x - 5, y - 5, 10, 4);
        destino.fillStyle = "#d9611f"; destino.fillRect(x - 4, y - 14, 8, 9);
        destino.fillStyle = "#f4a531"; destino.fillRect(x - 3, y - 12, 6, 6);
        destino.fillStyle = "#ffe9a3"; destino.fillRect(x - 1, y - 10, 2, 4);
    });
    destino.save();
    destino.globalCompositeOperation = "lighter";
    (mapa.antorchas || []).forEach(function(a) { halo(a[0], a[1] - 8, 95, "255,150,60", 0.32); });
    (mapa.brillos || []).forEach(function(b) { halo(b[0], b[1], 56, "90,170,255", 0.32); });
    mapa.cristales.forEach(function(k) { halo(k.x, k.y, 48, "90,170,255", 0.28); });
    destino.restore();
}


// ==========================================
// ESTILO NUEVO DEL BOSQUE OLVIDADO (fase C3.4)
// ==========================================
// El MISMO mapa que envía el servidor (mismas baldosas, mismas colisiones),
// dibujado con más detalle:
//  - las paredes lejanas de cada sala se convierten en bosque con árboles reales
//  - los edificios tienen muros con fachada y quedan rodeados de bosque
//  - la cueva tiene un borde de roca natural
//  - caminos de tierra o adoquín que salen de cada puerta
//  - vegetación en los bordes, sombras y una capa de luz por zona
// Los árboles y arbustos nuevos se colocan con la semilla del mapa: todos los
// jugadores ven exactamente lo mismo. Sus pies están siempre en baldosas que
// ya eran pared, así que no cambian por dónde se puede andar.
//
// Interruptor: false = dibujo anterior (fase C3.3).
const ESTILO_NUEVO = true;

let analisisNuevo = null;   // qué es cada baldosa en el dibujo nuevo
let capaLuzMapa = null;     // luz de toda la partida (se calcula una vez)

// Fondo completo del estilo nuevo (lo llama crearFondo de juego.js)
function crearFondoNuevo(destino) {
    analisisNuevo = analizar();
    dibujarFondoNuevo(destino, analisisNuevo);
    brillosFinales(destino);
    capaLuzMapa = capaLuz(analisisNuevo);
}

function azar(seed) {
    return function() {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const EDIFICIO = { t: true, c: true, p: true };

// ----- 1. Qué es cada baldosa en el dibujo nuevo -----
// "suelo": se pisa. "muro": pared de piedra visible. "roca": borde de la cueva.
// "bosque": todo lo demás (relleno con árboles).
function analizar() {
    const F = mapa.baldosas.length, C = mapa.baldosas[0].length, r = mapa.rejillaModulos;
    const pared = (c, f) => f < 0 || f >= F || c < 0 || c >= C || mapa.baldosas[f][c] === mapa.baldosas[f][c].toUpperCase();
    const zona = (c, f) => mapa.baldosas[Math.max(0, Math.min(F - 1, f))][Math.max(0, Math.min(C - 1, c))].toLowerCase();
    const mod = (c, f) => Math.floor(f / r.alto) * r.columnas + Math.floor(c / r.ancho);
    const tipo = [];
    for (let f = 0; f < F; f++) {
        tipo.push([]);
        for (let c = 0; c < C; c++) {
            if (!pared(c, f)) { tipo[f].push("suelo"); continue; }
            const z = zona(c, f);
            if (!EDIFICIO[z] && z !== "g") { tipo[f].push("bosque"); continue; }
            // distancia al suelo de la misma sala
            let d = 9;
            for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
                const cc = c + dx, ff = f + dy;
                if (cc < 0 || ff < 0 || cc >= C || ff >= F || pared(cc, ff) || mod(cc, ff) !== mod(c, f)) continue;
                d = Math.min(d, Math.max(Math.abs(dx), Math.abs(dy)));
            }
            if (z === "g") tipo[f].push(d <= 1 ? "roca" : "lejos");
            else tipo[f].push(d <= 1 ? "muro" : "lejos");
        }
    }
    // Lo "lejos" que llega al borde de la sala es bosque; lo que queda dentro (pilares
    // gruesos) sigue siendo muro o roca.
    const cola = [];
    for (let f = 0; f < F; f++) for (let c = 0; c < C; c++) {
        if (tipo[f][c] !== "lejos") continue;
        const mx = c % r.ancho, my = f % r.alto;
        if (mx === 0 || my === 0 || mx === r.ancho - 1 || my === r.alto - 1) { tipo[f][c] = "bosque"; cola.push([c, f]); }
    }
    while (cola.length) {
        const [c, f] = cola.pop();
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function(d) {
            const cc = c + d[0], ff = f + d[1];
            if (cc < 0 || ff < 0 || cc >= C || ff >= F || tipo[ff][cc] !== "lejos" || mod(cc, ff) !== mod(c, f)) return;
            tipo[ff][cc] = "bosque"; cola.push([cc, ff]);
        });
    }
    for (let f = 0; f < F; f++) for (let c = 0; c < C; c++)
        if (tipo[f][c] === "lejos") tipo[f][c] = zona(c, f) === "g" ? "roca" : "muro";
    // Las paredes de piedra que miran al sur (las que ve el jugador) tienen 3 baldosas:
    // dos de fachada y una de remate.
    for (let f = 0; f < F; f++) for (let c = 0; c < C; c++) {
        if (tipo[f][c] !== "suelo" || !EDIFICIO[zona(c, f)]) continue;
        for (let k = 1; k <= 3; k++) {
            const ff = f - k;
            if (ff < 0 || !pared(c, ff) || mod(c, ff) !== mod(c, f)) break;
            if (tipo[ff][c] === "bosque") tipo[ff][c] = "muro";
        }
    }
    return { F, C, r, tipo, zona, mod, pared, es: (c, f, t) => f >= 0 && f < F && c >= 0 && c < C && tipo[f][c] === t };
}

// Bordes automáticos con una condición cualquiera (igual que bordes() de mapa-generado.js)
function autoBordes(destino, hoja, bx, by, condicion, centros, A) {
    for (let f = 0; f < A.F; f++) for (let c = 0; c < A.C; c++) {
        if (!condicion(c, f)) continue;
        const n = condicion(c, f - 1), s = condicion(c, f + 1), o = condicion(c - 1, f), e = condicion(c + 1, f);
        let col = 1, fila = 3;
        if (!n) fila = 2; else if (!s) fila = 4;
        if (!o) col = 0; else if (!e) col = 2;
        if (col === 1 && fila === 3 && centros) {
            const v = centros[(c * 7 + f * 13) % centros.length];
            baldosa(destino, hoja, v[0], v[1], c, f);
        } else baldosa(destino, hoja, bx + col, by + fila, c, f);
    }
}

// ----- 2. Caminos que salen de cada puerta hacia el centro de la sala (bosque y jardín) -----
function caminos(A) {
    const camino = A.tipo.map(fila => fila.map(() => false));
    mapa.puertas.forEach(function(p) {
        [p.a, p.b].forEach(function(n) {
            const sala = mapa.salas[n];
            if (sala.zona !== "bosque" && sala.zona !== "jardin") return;
            let x = Math.floor(p.centro.x / BALDOSA), y = Math.floor(p.centro.y / BALDOSA);
            const cx = Math.floor(sala.centro.x / BALDOSA), cy = Math.floor(sala.centro.y / BALDOSA);
            // L: primero se aleja de la puerta, luego va al centro
            const horizontalPrimero = Math.abs(p.centro.x - sala.centro.x) > Math.abs(p.centro.y - sala.centro.y) &&
                (x % A.r.ancho === 0 || x % A.r.ancho === A.r.ancho - 1 || (x + 1) % A.r.ancho === 0);
            let pasos = 0;
            while ((x !== cx || y !== cy) && pasos++ < 60) {
                const mueveX = horizontalPrimero ? x !== cx : y === cy;
                if (mueveX) x += Math.sign(cx - x); else y += Math.sign(cy - y);
                for (let dy = -1; dy <= 0; dy++) for (let dx = -1; dx <= 0; dx++) {
                    const c = x + dx, f = y + dy;
                    if (A.es(c, f, "suelo") && A.mod(c, f) === sala.casilla) {
                        const t = mapa.terreno[f][c];
                        if (t === "." || t === "g" || t === "d") camino[f][c] = true;
                    }
                }
            }
        });
    });
    return camino;
}

// ----- 3. Dibujo del fondo -----
// ----- Suelo de piedra con imagen IA (assets/img/ia/suelo-piedra.png) -----
// Interruptor: false = vuelve al suelo anterior de las ruinas.
// Cuatro variantes (original, espejos y giro) elegidas por posición: el mismo
// mapa da el mismo dibujo para todos los jugadores.
const SUELO_IA_ACTIVO = true;
const ZONAS_SUELO_IA = ["t", "c", "g", "p"];
// Oscurecimiento de la piedra: multiplica por este color (cuanto menor, más oscuro)
const OSCURIDAD_SUELO_IA = "rgb(118, 124, 150)";
const imagenSueloIA = new Image();
imagenSueloIA.src = "assets/img/ia/suelo-piedra.png";
let variantesSueloIA = null;

function prepararVariantesSueloIA() {
    const base = document.createElement("canvas");
    base.width = 32; base.height = 32;
    base.getContext("2d").drawImage(imagenSueloIA, 0, 0, 32, 32);
    const sombra = base.getContext("2d");
    sombra.globalCompositeOperation = "multiply";
    sombra.fillStyle = OSCURIDAD_SUELO_IA;
    sombra.fillRect(0, 0, 32, 32);
    sombra.globalCompositeOperation = "source-over";
    const giros = [[1, 1], [-1, 1], [1, -1], [-1, -1]];   // original, espejo H, espejo V, giro 180
    variantesSueloIA = giros.map(function(g) {
        const c = document.createElement("canvas");
        c.width = 32; c.height = 32;
        const x = c.getContext("2d");
        x.translate(g[0] < 0 ? 32 : 0, g[1] < 0 ? 32 : 0);
        x.scale(g[0], g[1]);
        x.drawImage(base, 0, 0);
        return c;
    });
}

// Devuelve true si ha dibujado la baldosa de piedra IA
function dibujarSueloIA(destino, c, f) {
    if (!SUELO_IA_ACTIVO || !imagenSueloIA.complete || !imagenSueloIA.naturalWidth) return false;
    if (!variantesSueloIA) prepararVariantesSueloIA();
    const h = (c * 73856093) ^ (f * 19349663);
    const v = variantesSueloIA[Math.abs(h) % variantesSueloIA.length];
    destino.drawImage(v, c * BALDOSA, f * BALDOSA);
    return true;
}

function dibujarFondoNuevo(destino, A) {
    prepararHojasOlvidado();
    const rnd = azar(mapa.semilla);
    // Suelo base de cada zona (como ahora)
    for (let f = 0; f < A.F; f++) for (let c = 0; c < A.C; c++) {
        const z = ZONAS_DIBUJO[A.zona(c, f)];
        const s = z.suelo[(c * 7 + f * 13) % z.suelo.length];
        if (A.tipo[f][c] === "bosque") {
            const borde = [[0,1],[0,-1],[1,0],[-1,0],[1,1],[-1,1],[1,-1],[-1,-1]].some(d => A.es(c + d[0], f + d[1], "suelo"));
            if (borde) baldosa(destino, "terreno", (c * 7 + f * 13) % 3, 12, c, f);
            else destino.drawImage(hojas.bosqueOscuro, 64 + (c * BALDOSA) % 64, 192 + (f * BALDOSA) % 64, BALDOSA, BALDOSA, c * BALDOSA, f * BALDOSA, BALDOSA, BALDOSA);
        }
        else if (!(A.tipo[f][c] === "suelo" && ZONAS_SUELO_IA.includes(A.zona(c, f)) && dibujarSueloIA(destino, c, f))) baldosa(destino, s[0], s[1], s[2], c, f);
    }
    // Suelos con bordes (los mismos que ahora)
    bordes(destino, "b", "terreno", 0, 14, "~", null);
    bordes(destino, "t", "terreno", 15, 21, "ks", null);
    bordes(destino, "t", "terreno", 0, 7, "g", null);
    bordes(destino, "j", "terreno", 0, 14, "~", null);
    bordes(destino, "j", "terreno", 0, 7, "g", null);
    bordes(destino, "g", "terreno", 3, 14, "~", null);
    const r = A.r;
    for (let f = 0; f < A.F; f++) for (let c = 0; c < A.C; c++) {
        if (A.zona(c, f) !== "c" || A.tipo[f][c] !== "suelo") continue;
        const mx = c % r.ancho, my = f % r.alto;
        if ((mx >= 6 && mx <= 9) || (my >= 3 && my <= 6)) baldosa(destino, "ruinas", 12, 7, c, f);
    }
    // Caminos: tierra en el bosque, adoquín en el jardín
    const camino = caminos(A);
    const tierra = (c, f) => A.es(c, f, "suelo") && A.zona(c, f) === "b" && (camino[f][c] || mapa.terreno[f][c] === "d");
    autoBordes(destino, "terreno", 3, 0, tierra, [[4, 3], [4, 5]], A);
    const adoquin = (c, f) => A.es(c, f, "suelo") && A.zona(c, f) === "j" && (camino[f][c] || mapa.terreno[f][c] === "k");
    autoBordes(destino, "terreno", 24, 21, adoquin, null, A);

    // Suelo del bosque espeso: hierba oscura con borde irregular
    autoBordes(destino, "terreno", 6, 7, (c, f) => c < 0 || f < 0 || c >= A.C || f >= A.F || A.tipo[f][c] === "bosque", null, A);
    // el interior del bosque vuelve a ser copas (debajo de los árboles)
    for (let f = 0; f < A.F; f++) for (let c = 0; c < A.C; c++) {
        if (A.tipo[f][c] !== "bosque") continue;
        const borde = [[0,1],[0,-1],[1,0],[-1,0],[1,1],[-1,1],[1,-1],[-1,-1]].some(d => A.es(c + d[0], f + d[1], "suelo") || A.es(c + d[0], f + d[1], "muro") || A.es(c + d[0], f + d[1], "roca"));
        if (!borde) destino.drawImage(hojas.bosqueOscuro, 64 + (c * BALDOSA) % 64, 192 + (f * BALDOSA) % 64, BALDOSA, BALDOSA, c * BALDOSA, f * BALDOSA, BALDOSA, BALDOSA);
    }

    // Roca de la cueva
    destino.fillStyle = "#151a28";
    for (let f = 0; f < A.F; f++) for (let c = 0; c < A.C; c++) if (A.tipo[f][c] === "roca") destino.fillRect(c * BALDOSA, f * BALDOSA, BALDOSA, BALDOSA);
    autoBordes(destino, "terreno", 24, 0, (c, f) => A.es(c, f, "roca"), null, A);

    // Muros de piedra con fachada
    const muro = (c, f) => A.es(c, f, "muro");
    const cara = (c, f) => muro(c, f) && (!muro(c, f + 1) || !muro(c, f + 2));
    const hojaZona = { t: "ruinasCalida", c: "ruinas", p: "ruinasOscura" };
    for (let f = 0; f < A.F; f++) for (let c = 0; c < A.C; c++) {
        if (!muro(c, f)) continue;
        const z = A.zona(c, f), hoja = hojaZona[z];
        const caraCols = z === "c" ? [20, 21] : [2, 3, 4];
        if (!muro(c, f + 1)) { baldosa(destino, hoja, caraCols[c % caraCols.length], 9, c, f); continue; }
        if (!muro(c, f + 2)) { baldosa(destino, hoja, caraCols[c % caraCols.length], 8, c, f); continue; }
        // remate: losa de piedra oscura con canto claro donde termina el muro
        baldosa(destino, hoja, 9, 8, c, f);
        destino.fillStyle = z === "c" ? "rgba(30,18,45,0.55)" : "rgba(20,16,12,0.45)";
        destino.fillRect(c * BALDOSA, f * BALDOSA, BALDOSA, BALDOSA);
        const v = (cc, ff) => muro(cc, ff);
        destino.fillStyle = z === "t" ? "#c9b48a" : z === "c" ? "#8a76a8" : "#7d7a86";
        if (!v(c, f - 1)) destino.fillRect(c * BALDOSA, f * BALDOSA, BALDOSA, 3);
        if (!v(c - 1, f)) destino.fillRect(c * BALDOSA, f * BALDOSA, 3, BALDOSA);
        if (!v(c + 1, f)) destino.fillRect(c * BALDOSA + BALDOSA - 3, f * BALDOSA, 3, BALDOSA);
        destino.fillStyle = "rgba(0,0,0,0.35)";
        if (!v(c, f - 1)) destino.fillRect(c * BALDOSA, f * BALDOSA + 3, BALDOSA, 2);
        // musgo en algunos remates
        if (((c * 31 + f * 17) % 7) === 0) dibujarSprite(destino, "hierba1", c * BALDOSA + 16, f * BALDOSA + 24, 0.9, c % 2 === 0);
    }

    // Sombra al pie de muros, rocas y bosque (más suave y más larga que ahora)
    for (let f = 1; f < A.F; f++) for (let c = 0; c < A.C; c++) {
        if (A.tipo[f][c] !== "suelo" && !(A.tipo[f][c] === "bosque" && muro(c, f - 1))) continue;
        if (A.tipo[f - 1][c] === "suelo") continue;
        const g = destino.createLinearGradient(0, f * BALDOSA, 0, f * BALDOSA + 22);
        g.addColorStop(0, "rgba(5,8,14,0.45)"); g.addColorStop(1, "rgba(5,8,14,0)");
        destino.fillStyle = g; destino.fillRect(c * BALDOSA, f * BALDOSA, BALDOSA, 22);
    }
    for (let f = 0; f < A.F; f++) for (let c = 0; c < A.C; c++) {
        if (A.tipo[f][c] !== "suelo") continue;
        [[-1, 0], [1, 0]].forEach(function(d) {
            const cc = c + d[0];
            if (cc < 0 || cc >= A.C || A.tipo[f][cc] === "suelo") return;
            const x0 = d[0] < 0 ? c * BALDOSA : c * BALDOSA + BALDOSA;
            const g = destino.createLinearGradient(x0, 0, x0 - d[0] * 12, 0);
            g.addColorStop(0, "rgba(5,8,14,0.30)"); g.addColorStop(1, "rgba(5,8,14,0)");
            destino.fillStyle = g; destino.fillRect(Math.min(x0, x0 - d[0] * 12), f * BALDOSA, 12, BALDOSA);
        });
    }

    // Detalles planos del módulo (los mismos que ahora) y telarañas
    mapa.detalles.forEach(function(d) {
        destino.globalAlpha = d[5] || 1;
        dibujarSprite(destino, d[0], d[1], d[2], d[3] || 1, d[4] === 1);
        destino.globalAlpha = 1;
    });
    // Hierba y flores en el borde del bosque
    const plantas = ["hierbaAlta", "helecho1", "helecho2", "helecho4", "hierba1", "hierba2", "floresLila", "florPeq"];
    for (let f = 0; f < A.F; f++) for (let c = 0; c < A.C; c++) {
        if (!A.es(c, f, "suelo") || !"bj".includes(A.zona(c, f)) || camino[f][c]) continue;
        const junto = A.es(c, f - 1, "bosque") || A.es(c - 1, f, "bosque") || A.es(c + 1, f, "bosque") || A.es(c, f + 1, "bosque");
        if (junto && rnd() < 0.75) dibujarSprite(destino, plantas[Math.floor(rnd() * plantas.length)], c * BALDOSA + 6 + rnd() * 20, f * BALDOSA + 14 + rnd() * 16, 1, rnd() < 0.5);
    }
    // Musgo y plantas al pie de los muros de piedra
    for (let f = 0; f < A.F; f++) for (let c = 0; c < A.C; c++) {
        if (!A.es(c, f, "suelo") || !muro(c, f - 1) || rnd() > 0.28) continue;
        dibujarSprite(destino, ["helecho3", "helecho5", "hierba1", "helecho6"][Math.floor(rnd() * 4)], c * BALDOSA + 16, f * BALDOSA + 18, 0.9, rnd() < 0.5);
    }
    mapa.telaranas.forEach(function(t) { dibujarSprite(destino, "telarana", t.x, t.y + 28, 0.85); });
}

// ----- 4. Objetos nuevos: árboles del bosque espeso, arbustos del borde, rocas de la cueva -----
function objetosNuevos(A) {
    const rnd = azar(mapa.semilla ^ 0x5bd1);
    const lista = [];
    const libre = (c, f, t) => c < 0 || f < 0 || c >= A.C || f >= A.F || A.tipo[f][c] === t;
    const grandes = ["roble1", "roble2", "roble3", "roble4", "roble5", "roble6", "copaAncha", "copaAncha2", "arbolRedondo", "arbolBola", "arbolBola2"];
    const medianos = ["arbolMedio1", "arbolMedio2", "arbolMedio3", "abetoAlto", "arbolBola", "arbolBola2"];
    const ocupado = new Set();
    for (let y = 8; y < mapa.alto + 40; y += 26) for (let x = (y / 26 % 2) * 19; x < mapa.ancho + 30; x += 38) {
        const px = x + (rnd() - 0.5) * 22, py = y + (rnd() - 0.5) * 16;
        const c = Math.floor(px / BALDOSA), f = Math.floor(py / BALDOSA);
        if (!libre(c, f, "bosque") || !libre(c - 1, f, "bosque") || !libre(c + 1, f, "bosque")) continue;
        // el tronco (16 px por encima del pie) también tiene que estar sobre el bosque
        const ft = Math.floor((py - 16) / BALDOSA);
        if (!libre(c, ft, "bosque") || !libre(Math.floor((px - 10) / BALDOSA), ft, "bosque") || !libre(Math.floor((px + 10) / BALDOSA), ft, "bosque")) continue;
        const arriba2 = libre(c, f - 1, "bosque") && libre(c, f - 2, "bosque") && libre(c - 1, f - 1, "bosque") && libre(c + 1, f - 1, "bosque");
        const arriba3 = arriba2 && libre(c, f - 3, "bosque") && libre(c - 2, f, "bosque") && libre(c + 2, f, "bosque");
        let nombre, esc;
        if (arriba3 && rnd() < 0.7) { nombre = grandes[Math.floor(rnd() * grandes.length)]; esc = 0.75 + rnd() * 0.3; }
        else if (arriba2) { nombre = medianos[Math.floor(rnd() * medianos.length)]; esc = 0.75 + rnd() * 0.25; }
        else { nombre = ["arbusto1", "arbusto2", "arbusto3", "arbusto4", "arbusto5", "arbolPeq1", "arbolPeq2"][Math.floor(rnd() * 7)]; esc = 0.9 + rnd() * 0.3; }
        const clave = Math.round(px / 16) + "," + Math.round(py / 16);
        if (ocupado.has(clave)) continue;
        ocupado.add(clave);
        lista.push([nombre, Math.round(px), Math.round(py), esc, rnd() < 0.5 ? 1 : 0]);
    }
    // Arbustos que tapan el borde recto entre el bosque y los claros
    for (let f = 0; f < A.F; f++) for (let c = 0; c < A.C; c++) {
        if (!A.es(c, f, "bosque")) continue;
        const sur = A.es(c, f + 1, "suelo") && "bj".includes(A.zona(c, f + 1));
        const lado = (A.es(c - 1, f, "suelo") || A.es(c + 1, f, "suelo")) && "bj".includes(A.zona(c, f));
        if ((sur || lado) && rnd() < 0.8)
            lista.push([["arbusto1", "arbusto2", "arbusto3", "arbusto5", "arbusto4"][Math.floor(rnd() * 5)], c * BALDOSA + 16 + (rnd() - 0.5) * 10, f * BALDOSA + 30, 0.7 + rnd() * 0.2, rnd() < 0.5 ? 1 : 0]);
    }
    // Rocas en el borde de la cueva
    for (let f = 0; f < A.F; f++) for (let c = 0; c < A.C; c++) {
        if (!A.es(c, f, "roca") || rnd() > 0.35) continue;
        lista.push([["roca1", "roca2", "roca3", "roca4", "roca5", "rocasAltas"][Math.floor(rnd() * 6)], c * BALDOSA + 16, f * BALDOSA + 28, 0.6 + rnd() * 0.25, rnd() < 0.5 ? 1 : 0]);
    }
    return lista;
}

// ----- 5. Capa de luz: ambiente oscuro + luz de cada sala, antorchas, cristales y claros -----
function capaLuz(A) {
    const L = document.createElement("canvas");
    L.width = mapa.ancho; L.height = mapa.alto;
    const g = L.getContext("2d");
    g.fillStyle = "rgb(46, 50, 80)";   // oscuridad general (antes 66, 72, 108)
    g.fillRect(0, 0, L.width, L.height);
    g.globalCompositeOperation = "lighter";
    function luz(x, y, radio, color) {
        const gr = g.createRadialGradient(x, y, 0, x, y, radio);
        gr.addColorStop(0, "rgba(" + color + ",1)");
        gr.addColorStop(1, "rgba(" + color + ",0)");
        g.fillStyle = gr;
        g.fillRect(x - radio, y - radio, radio * 2, radio * 2);
    }
    const AMBIENTE = { bosque: "62,68,50", jardin: "75,80,56", templo: "165,135,85", cripta: "70,55,95", pasadizo: "55,48,70", galeria: "45,80,140" };
    mapa.salas.forEach(function(s) { luz(s.centro.x, s.centro.y, 360, AMBIENTE[s.zona]); });
    // Claros de sol en el bosque y el jardín
    const rnd = azar(mapa.semilla ^ 0x77);
    for (let i = 0; i < 70; i++) {
        const x = rnd() * mapa.ancho, y = rnd() * mapa.alto, c = Math.floor(x / BALDOSA), f = Math.floor(y / BALDOSA);
        if (A.es(c, f, "suelo") && "bj".includes(A.zona(c, f))) luz(x, y, 40 + rnd() * 50, "45,42,25");
    }
    (mapa.antorchas || []).forEach(a => luz(a[0], a[1] + 10, 170, "255,150,70"));
    (mapa.brillos || []).forEach(b => luz(b[0], b[1], 110, "70,150,255"));
    mapa.cristales.forEach(k => luz(k.x, k.y, 90, "70,150,255"));
    return L;
}

// Antorchas y brillos encima de la luz
function brillosFinales(destino) {
    function halo(x, y, radio, color, alfa) {
        const gr = destino.createRadialGradient(x, y, 0, x, y, radio);
        gr.addColorStop(0, "rgba(" + color + "," + alfa + ")");
        gr.addColorStop(1, "rgba(" + color + ",0)");
        destino.fillStyle = gr;
        destino.fillRect(x - radio, y - radio, radio * 2, radio * 2);
    }
    (mapa.antorchas || []).forEach(function(a) {
        const x = a[0], y = a[1];
        destino.fillStyle = "#1c140e"; destino.fillRect(x - 2, y - 2, 4, 12);
        destino.fillStyle = "#6b5236"; destino.fillRect(x - 5, y - 5, 10, 4);
        destino.fillStyle = "#d9611f"; destino.fillRect(x - 4, y - 14, 8, 9);
        destino.fillStyle = "#f4a531"; destino.fillRect(x - 3, y - 12, 6, 6);
        destino.fillStyle = "#ffe9a3"; destino.fillRect(x - 1, y - 10, 2, 4);
    });
    destino.save();
    destino.globalCompositeOperation = "lighter";
    (mapa.antorchas || []).forEach(a => halo(a[0], a[1] - 8, 60, "255,160,70", 0.35));
    (mapa.brillos || []).forEach(b => halo(b[0], b[1], 40, "110,180,255", 0.30));
    mapa.cristales.forEach(k => halo(k.x, k.y, 34, "110,180,255", 0.25));
    destino.restore();
}
