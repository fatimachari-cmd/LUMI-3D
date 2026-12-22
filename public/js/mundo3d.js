// ==========================================
// MUNDO 3D (Three.js)
// ==========================================
// Dibuja la partida en 3D. Todo lo demás sigue igual: el servidor mueve a
// los jugadores y reparte las luces, y juego.js recibe los mensajes, lleva
// el marcador y llama a Mundo3D.dibujar() en cada fotograma.
//
// Coordenadas: el mundo del servidor está en píxeles (2048 x 1280) y cada
// baldosa mide 32 px. En 3D, 1 unidad = 1 baldosa:
//   píxel (x, y)  ->  3D (x / 32, altura, y / 32)
//
// Lee estas variables de juego.js: mapa, jugadoresJuego, luces, cristal,
// destellos, textosPuntos, zoom, TIPOS_CRISTAL, socket y las funciones
// buscarYo, buscarLider, colorJugador y cambiarZoom.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

const PX = 1 / 32;                       // píxeles del servidor -> unidades 3D
const ES_TACTIL = window.matchMedia("(pointer: coarse)").matches;

// ----- Calidad gráfica (pantalla de opciones, localStorage "lumiCalidad") -----
// alta: sombras, imagen nítida, 10 luces de colores, 140 luciérnagas.
// baja: sin sombras, imagen a resolución normal, 4 luces, la mitad de luciérnagas.
// auto: alta en ordenador; baja en móvil o si el juego va lento (menos de 40 fps).
let calidadBaja = false;
let bajadaAutomatica = false;       // el modo auto ha visto que el juego iba lento
const fps = { fotogramas: 0, desde: 0, medidas: 0 };
function calidadElegida() {
    const c = localStorage.getItem("lumiCalidad");
    return c === "baja" || c === "alta" ? c : "auto";
}
function aplicarCalidad() {
    const elegida = calidadElegida();
    calidadBaja = elegida === "baja" || (elegida === "auto" && (ES_TACTIL || bajadaAutomatica));
    if (!renderer) return;
    renderer.setPixelRatio(calidadBaja ? 1 : Math.min(window.devicePixelRatio || 1, ES_TACTIL ? 1.5 : 2));
    const ancho = lienzo.clientWidth, alto = lienzo.clientHeight;
    if (ancho && alto) renderer.setSize(ancho, alto, false);
    poolLuces.forEach(function(l, i) { l.visible = !calidadBaja || i < 4; });
    if (renderer.shadowMap.enabled === calidadBaja) {
        renderer.shadowMap.enabled = !calidadBaja;
        // Los materiales tienen que recompilarse para quitar o poner las sombras
        escena.traverse(function(o) {
            if (!o.material) return;
            (Array.isArray(o.material) ? o.material : [o.material]).forEach(function(m) { m.needsUpdate = true; });
        });
    }
    if (lucesAire) lucesAire.geometry.setDrawRange(0, calidadBaja ? Math.floor(NUM_LUCIERNAGAS / 2) : NUM_LUCIERNAGAS);
}
// Modo auto: mide los fps durante la partida y baja la calidad si va lento
function vigilarFps(tiempo) {
    if (calidadBaja || calidadElegida() !== "auto") return;
    if (!fps.desde) { fps.desde = tiempo; fps.fotogramas = 0; return; }
    fps.fotogramas++;
    if (tiempo - fps.desde < 3000) return;
    const media = fps.fotogramas * 1000 / (tiempo - fps.desde);
    fps.desde = tiempo;
    fps.fotogramas = 0;
    fps.medidas++;
    if (fps.medidas > 1 && document.visibilityState === "visible" && media < 40) {   // la primera medida incluye la carga
        bajadaAutomatica = true;
        aplicarCalidad();
    }
}

// ----- Colores del mundo -----
const COLOR_SUELO = { b: 0x4f8a3c, j: 0x5f9e45, t: 0xc4a878, c: 0x6a6680, g: 0x8590ad, p: 0x8a7a66 };
const COLOR_TERRENO = { d: 0x9a7448, g: 0x5a9a46, k: 0x9a9aa2, s: 0xb8b2a2 };
const COLOR_PARED = { T: 0xb39a70, C: 0x4a4659, G: 0x6a7389, P: 0x66584a };
const COLOR_FONDO = 0x0b1026;

// ----- Modelos 3D de Kenney (CC0, ver assets/modelos/CREDITS.md) -----
// Mientras se cargan (o si fallan) se usan las formas sencillas de siempre.
const RUTA_MODELOS = "assets/modelos/";
const ARBOLES_BOSQUE = ["tree_default", "tree_detailed", "tree_oak", "tree_fat", "tree_tall",
    "tree_pineRoundA", "tree_pineTallA", "tree_pineDefaultA", "tree_default_dark", "tree_oak_dark", "tree_detailed_dark", "tree_cone"];
const MODELOS_NATURALEZA = ARBOLES_BOSQUE.concat(["tree_pineRoundC", "rock_largeA", "rock_largeC", "rock_smallA", "rock_smallC", "rock_tallA",
    "statue_column", "statue_columnDamaged", "statue_block", "statue_head", "plant_bush", "plant_bushLarge", "plant_bushDetailed",
    "log_large", "log", "mushroom_red", "mushroom_tan", "mushroom_redGroup", "flower_purpleA", "flower_redA", "flower_yellowA",
    "grass", "grass_large", "grass_leafs"]);
const PERSONAJES = ["character-female-a", "character-male-a", "character-female-c", "character-male-c"];
const ALTO_PERSONAJE = 1.15;
const MODELOS = {};
let modelosListos = false;
let cargandoModelos = false;

// ----- Estado -----
let renderer = null, escena = null, camara = null, lienzo = null;
let mapaConstruido = null;               // el objeto «mapa» con el que se hizo el mundo
let grupoMundo = null;                    // suelo, paredes y objetos (se rehace en cada partida)
let grupoVivo = null;                     // jugadores, luces, cristal... (se reutiliza)
let luna = null;
const fuentesDeLuz = [];                  // luces fijas del mapa (antorchas, cristales del suelo)
let poolLuces = [];                       // PointLight reutilizables (número fijo: no recompila)
const objetivoCamara = new THREE.Vector3();
let camaraLista = false;

const jugadores3d = new Map();            // id -> { grupo, ... }
const luces3d = new Map();                // id de la luz -> grupo
let cristal3d = null;
const anillos = new Map();                // destello -> malla

// Árboles y objetos altos que se vuelven transparentes si tapan a tu explorador
const copasTapables = [];                 // { malla, fantasma, i, x, z, matriz }
const objetosTapables = [];               // { grupo, x, z }
const fantasmas = [];                     // mallas transparentes (una por tipo de copa)
let ultimaRevisionTapados = { x: -99, z: -99 };

// Lucioles, chispas y temblor de cámara
let lucesAire = null;                     // nube de luciérnagas que vuela por el bosque
const chispas = [];                       // { puntos, velocidades, inicio }
let temblor = 0;                          // 0..1: baja sola cada fotograma
let estabaBloqueado = false;
const textos3d = new Map();               // texto "+100" -> sprite


// ==========================================
// TEXTURAS QUE SE DIBUJAN CON CÓDIGO
// ==========================================
function texturaBrillo() {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.25, "rgba(255,255,255,0.55)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}
let TEXTURA_BRILLO = null;

function spriteBrillo(color, tamano) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: TEXTURA_BRILLO, color: color, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false
    }));
    s.scale.set(tamano, tamano, 1);
    return s;
}

// Texto en un sprite (nombres y "+100"): siempre mira a la cámara
function spriteTexto(texto, color, tamanoLetra) {
    const c = document.createElement("canvas");
    const g = c.getContext("2d");
    const fuente = "800 " + tamanoLetra + "px Nunito, sans-serif";
    g.font = fuente;
    const ancho = Math.ceil(g.measureText(texto).width) + 16;
    c.width = ancho;
    c.height = tamanoLetra + 16;
    g.font = fuente;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineWidth = Math.max(3, tamanoLetra / 6);
    g.lineJoin = "round";
    g.strokeStyle = "rgba(11, 16, 38, 0.9)";
    g.strokeText(texto, ancho / 2, c.height / 2);
    g.fillStyle = color;
    g.fillText(texto, ancho / 2, c.height / 2);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false }));
    const alto = 0.42 * tamanoLetra / 28;
    s.scale.set(alto * c.width / c.height, alto, 1);
    s.renderOrder = 10;
    return s;
}

// Número "aleatorio" que depende solo de la casilla (todos ven el mismo bosque)
function azar(a, b, semilla) {
    let h = (a * 374761393 + b * 668265263 + (semilla || 0) * 1274126177) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function colorCss(numero) {
    const valor = colorJugador(numero);
    return new THREE.Color(valor || "#ffffff");
}

function colorRgb(texto) {             // "255, 200, 60" -> THREE.Color
    const p = String(texto).split(",").map(function(n) { return Number(n) / 255; });
    return new THREE.Color(p[0], p[1], p[2]);
}


// ==========================================
// PREPARAR (una sola vez)
// ==========================================
function preparar() {
    if (renderer) return;
    const marco = document.querySelector(".juego-marco");
    lienzo = document.createElement("canvas");
    lienzo.id = "mapa3d";
    lienzo.setAttribute("aria-label", "Mapa del bosque");
    canvasMapa.after(lienzo);
    canvasMapa.style.display = "none";

    renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: !ES_TACTIL, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, ES_TACTIL ? 1.5 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    escena = new THREE.Scene();
    escena.background = new THREE.Color(COLOR_FONDO);
    escena.fog = new THREE.Fog(COLOR_FONDO, 14, 34);

    camara = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 200);

    // Noche: cielo azul tenue y luna
    escena.add(new THREE.HemisphereLight(0x8fa0f0, 0x34442c, 1.35));
    luna = new THREE.DirectionalLight(0xc8d4ff, 2.0);
    luna.castShadow = true;
    luna.shadow.mapSize.set(ES_TACTIL ? 1024 : 2048, ES_TACTIL ? 1024 : 2048);
    const sc = luna.shadow.camera;
    sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 60;
    luna.shadow.bias = -0.0008;
    escena.add(luna);
    escena.add(luna.target);

    // Luces de colores reutilizables: siempre las mismas (Three.js no recompila)
    for (let i = 0; i < 10; i++) {
        const l = new THREE.PointLight(0xffffff, 0, 6, 1.6);
        escena.add(l);
        poolLuces.push(l);
    }

    TEXTURA_BRILLO = texturaBrillo();
    aplicarCalidad();
    cargarModelos();
    grupoVivo = new THREE.Group();
    escena.add(grupoVivo);

    // La rueda del ratón también hace zoom sobre el mapa 3D
    let rueda = 0;
    lienzo.addEventListener("wheel", function(event) {
        event.preventDefault();
        rueda += event.deltaY;
        if (Math.abs(rueda) >= 100) {
            cambiarZoom(rueda < 0 ? 1 : -1);
            rueda = 0;
        }
    }, { passive: false });
}


// ==========================================
// CONSTRUIR EL MAPA (una vez por partida)
// ==========================================
function vaciarGrupo(grupo) {
    grupo.traverse(function(o) {
        if (o.userData.compartido) return;     // piezas de los modelos: se reutilizan
        if (o.userData.geometriaCompartida) { if (o.material) o.material.dispose(); return; }
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
            (Array.isArray(o.material) ? o.material : [o.material]).forEach(function(m) {
                if (m.map && m.map !== TEXTURA_BRILLO) m.map.dispose();
                m.dispose();
            });
        }
    });
}

function construirMapa(m) {
    if (grupoMundo) {
        escena.remove(grupoMundo);
        vaciarGrupo(grupoMundo);
    }
    fuentesDeLuz.length = 0;
    copasTapables.length = 0;
    objetosTapables.length = 0;
    fantasmas.length = 0;
    ultimaRevisionTapados = { x: -99, z: -99 };
    grupoMundo = new THREE.Group();
    escena.add(grupoMundo);
    mapaConstruido = m;
    camaraLista = false;

    if (!m.baldosas) {
        construirMapaSencillo(m);      // mapa fijo de reserva: solo suelo y paso
        return;
    }
    const filas = m.baldosas.length, columnas = m.baldosas[0].length;
    const semilla = m.semilla || 1;

    construirSuelo(m, filas, columnas, semilla);
    construirParedes(m, filas, columnas, semilla);
    construirAgua(m, filas, columnas);
    (m.objetos || []).forEach(function(o) { ponerObjeto(o, semilla); });
    ponerPlantasSuelo(m, semilla);
    (m.antorchas || []).forEach(function(a) { ponerAntorcha(a[0], a[1]); });
    (m.brillos || []).forEach(function(b) {
        const s = spriteBrillo(0x8fe3ff, 0.9);
        s.position.set(b[0] * PX, 0.6, b[1] * PX);
        grupoMundo.add(s);
    });
}

// Suelo: una textura pequeña (8 px por baldosa) pintada con el color de cada zona
function construirSuelo(m, filas, columnas, semilla) {
    const P = 8;
    const c = document.createElement("canvas");
    c.width = columnas * P;
    c.height = filas * P;
    const g = c.getContext("2d");
    const color = new THREE.Color();
    for (let f = 0; f < filas; f++) {
        for (let k = 0; k < columnas; k++) {
            const letra = m.baldosas[f][k];
            const zona = letra.toLowerCase();
            const terreno = m.terreno ? m.terreno[f][k] : ".";
            color.setHex(COLOR_TERRENO[terreno] || COLOR_SUELO[zona] || 0x2c5428);
            if (letra !== zona && zona === "b") color.multiplyScalar(0.6);   // suelo bajo el bosque cerrado
            for (let y = 0; y < P; y++) {
                for (let x = 0; x < P; x++) {
                    const ruido = 0.86 + azar(k * P + x, f * P + y, semilla) * 0.28;
                    g.fillStyle = "rgb(" + Math.round(color.r * 255 * ruido) + "," +
                        Math.round(color.g * 255 * ruido) + "," + Math.round(color.b * 255 * ruido) + ")";
                    g.fillRect(k * P + x, f * P + y, 1, 1);
                }
            }
        }
    }
    // Detalles planos (flores, hierba, setas): puntitos de color en el suelo
    const coloresDetalle = ["#E88BC4", "#B9A2F5", "#7FC8F8", "#F2C14E", "#E5574F", "#9BD37A"];
    (m.detalles || []).forEach(function(d, i) {
        const x = d[1] / 32 * P, y = d[2] / 32 * P;
        g.fillStyle = /flor|seta/i.test(d[0]) ? coloresDetalle[i % coloresDetalle.length] : "#5f9a4a";
        g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
    });
    const textura = new THREE.CanvasTexture(c);
    textura.colorSpace = THREE.SRGBColorSpace;
    textura.magFilter = THREE.NearestFilter;
    textura.anisotropy = 4;

    const suelo = new THREE.Mesh(
        new THREE.PlaneGeometry(columnas, filas),
        new THREE.MeshStandardMaterial({ map: textura, roughness: 0.95 })
    );
    suelo.rotation.x = -Math.PI / 2;
    suelo.position.set(columnas / 2, 0, filas / 2);
    suelo.receiveShadow = true;
    grupoMundo.add(suelo);

    // Un borde oscuro alrededor del mapa, para que no se vea el vacío
    const borde = new THREE.Mesh(
        new THREE.PlaneGeometry(columnas + 60, filas + 60),
        new THREE.MeshStandardMaterial({ color: 0x0f1a10, roughness: 1 })
    );
    borde.rotation.x = -Math.PI / 2;
    borde.position.set(columnas / 2, -0.02, filas / 2);
    grupoMundo.add(borde);
}

// Paredes: bosque cerrado = árboles, jardín = setos, edificios = bloques de piedra
function construirParedes(m, filas, columnas, semilla) {
    const piedra = [], setos = [], arboles = [];
    for (let f = 0; f < filas; f++) {
        for (let k = 0; k < columnas; k++) {
            const letra = m.baldosas[f][k];
            if (letra === letra.toLowerCase()) continue;
            if (letra === "B") arboles.push([k + 0.5, f + 0.5, azar(k, f, semilla)]);
            else if (letra === "J") setos.push([k, f]);
            else piedra.push([k, f, letra]);
        }
    }
    // Árboles de fuera del mapa: el bosque sigue más allá del borde
    for (let k = -4; k < columnas + 4; k++) {
        for (let f = -4; f < filas + 4; f++) {
            if (k >= 0 && k < columnas && f >= 0 && f < filas) continue;
            if (azar(k, f, semilla + 7) < 0.55) arboles.push([k + 0.5, f + 0.5, azar(k, f, semilla)]);
        }
    }

    const matriz = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3(), esc = new THREE.Vector3();
    const color = new THREE.Color();

    if (piedra.length) {
        const bloques = new THREE.InstancedMesh(
            new THREE.BoxGeometry(1, 1, 1),
            new THREE.MeshStandardMaterial({ roughness: 0.9 }),
            piedra.length
        );
        piedra.forEach(function(p, i) {
            const alto = 1.25 + azar(p[0], p[1], semilla + 3) * 0.25;
            pos.set(p[0] + 0.5, alto / 2, p[1] + 0.5);
            esc.set(1, alto, 1);
            matriz.compose(pos, q.identity(), esc);
            bloques.setMatrixAt(i, matriz);
            color.setHex(COLOR_PARED[p[2]] || 0x666666).multiplyScalar(0.85 + azar(p[0], p[1], semilla + 5) * 0.3);
            bloques.setColorAt(i, color);
        });
        bloques.castShadow = true;
        bloques.receiveShadow = true;
        grupoMundo.add(bloques);
    }

    if (setos.length && modelosListos) {
        ponerInstancias("plant_bushDetailed", 0.95, setos.map(function(p) {
            return [p[0] + 0.5, p[1] + 0.5, azar(p[0], p[1], semilla)];
        }), { anchoMin: 1.15, girar: true });
    } else if (setos.length) {
        const seto = new THREE.InstancedMesh(
            new THREE.BoxGeometry(1, 0.9, 1),
            new THREE.MeshStandardMaterial({ roughness: 1 }),
            setos.length
        );
        setos.forEach(function(p, i) {
            pos.set(p[0] + 0.5, 0.45, p[1] + 0.5);
            matriz.compose(pos, q.identity(), esc.set(1, 1, 1));
            seto.setMatrixAt(i, matriz);
            seto.setColorAt(i, color.setHex(0x2f6a2a).multiplyScalar(0.8 + azar(p[0], p[1], semilla) * 0.4));
        });
        seto.castShadow = true;
        seto.receiveShadow = true;
        grupoMundo.add(seto);
    }

    ponerArboles(arboles, semilla);
}

// Muchos árboles con pocas mallas: troncos, copas redondas y abetos
function ponerArboles(lista, semilla) {
    if (!lista.length) return;
    if (modelosListos) {
        // Cada árbol elige un modelo según su número al azar (siempre el mismo)
        const porModelo = {};
        lista.forEach(function(a) {
            const nombre = ARBOLES_BOSQUE[Math.floor(azar(a[0] * 13, a[1] * 7, semilla) * ARBOLES_BOSQUE.length)];
            (porModelo[nombre] = porModelo[nombre] || []).push(a);
        });
        Object.keys(porModelo).forEach(function(nombre) {
            ponerInstancias(nombre, 2.5, porModelo[nombre], { tapable: true, girar: true, variar: 0.3 });
        });
        return;
    }
    const redondos = [], abetos = [];
    lista.forEach(function(a) { (a[2] < 0.6 ? redondos : abetos).push(a); });

    const matriz = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const eje = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3(), esc = new THREE.Vector3();
    const color = new THREE.Color();

    const troncos = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.1, 0.16, 1, 6),
        new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 1 }),
        lista.length
    );
    lista.forEach(function(a, i) {
        const alto = 0.7 + a[2] * 0.5;
        pos.set(a[0], alto / 2, a[1]);
        matriz.compose(pos, q.identity(), esc.set(1, alto, 1));
        troncos.setMatrixAt(i, matriz);
    });
    troncos.castShadow = true;
    grupoMundo.add(troncos);

    if (redondos.length) {
        const copas = new THREE.InstancedMesh(
            new THREE.IcosahedronGeometry(0.62, 0),
            new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }),
            redondos.length
        );
        redondos.forEach(function(a, i) {
            const t = 0.85 + azar(a[0] * 3, a[1] * 7, semilla) * 0.5;
            pos.set(a[0] + (a[2] - 0.3) * 0.3, 1.1 + a[2] * 0.6, a[1]);
            q.setFromAxisAngle(eje, a[2] * 6.28);
            matriz.compose(pos, q, esc.set(t, t * 0.9, t));
            copas.setMatrixAt(i, matriz);
            copas.setColorAt(i, color.setHSL(0.27 + a[2] * 0.08, 0.5, 0.26 + a[2] * 0.12));
        });
        copas.castShadow = true;
        copas.receiveShadow = true;
        grupoMundo.add(copas);
        registrarTapables(copas, redondos);
    }

    if (abetos.length) {
        const conos = new THREE.InstancedMesh(
            new THREE.ConeGeometry(0.52, 1.6, 7),
            new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }),
            abetos.length
        );
        abetos.forEach(function(a, i) {
            const t = 0.8 + azar(a[0] * 5, a[1] * 3, semilla) * 0.5;
            pos.set(a[0], 1.35 * t + 0.3, a[1]);
            q.setFromAxisAngle(eje, a[2] * 6.28);
            matriz.compose(pos, q, esc.set(t, t, t));
            conos.setMatrixAt(i, matriz);
            conos.setColorAt(i, color.setHSL(0.31 + a[2] * 0.04, 0.42, 0.2 + a[2] * 0.08));
        });
        conos.castShadow = true;
        conos.receiveShadow = true;
        grupoMundo.add(conos);
        registrarTapables(conos, abetos);
    }
}

// Copia transparente de una malla de copas: ahí se dibujan las que tapan
const MAX_FANTASMAS = 40;
function registrarTapables(malla, lista) {
    const fantasma = new THREE.InstancedMesh(malla.geometry, new THREE.MeshStandardMaterial({
        color: malla.material.color ? malla.material.color.clone() : 0xffffff,
        roughness: 0.9, flatShading: true, transparent: true, opacity: 0.28, depthWrite: false
    }), MAX_FANTASMAS);
    fantasma.userData.compartido = malla.userData.compartido === true;
    fantasma.count = 0;
    fantasma.frustumCulled = false;
    fantasma.setColorAt(0, new THREE.Color());
    grupoMundo.add(fantasma);
    fantasmas.push(fantasma);
    lista.forEach(function(a, i) {
        const m = new THREE.Matrix4();
        malla.getMatrixAt(i, m);
        copasTapables.push({ malla: malla, fantasma: fantasma, i: i, x: a[0], z: a[1], matriz: m, oculto: false });
    });
}

// ¿Este punto del mundo queda entre la cámara y tu explorador?
// La cámara mira desde el sur (z mayor), así que tapa lo que está justo debajo.
function tapa(x, z, px, pz) {
    const dz = z - pz;
    return dz > -0.4 && dz < 3.2 && Math.abs(x - px) < 1.1 + dz * 0.15;
}

const MATRIZ_CERO = new THREE.Matrix4().makeScale(0, 0, 0);
function revisarTapados() {
    const yo = buscarYo();
    if (!yo) return;
    const px = yo.x * PX, pz = yo.y * PX;
    if (Math.abs(px - ultimaRevisionTapados.x) < 0.05 && Math.abs(pz - ultimaRevisionTapados.z) < 0.05) return;
    ultimaRevisionTapados = { x: px, z: pz };

    fantasmas.forEach(function(f) { f.count = 0; });
    const tocadas = new Set();
    const color = new THREE.Color();
    copasTapables.forEach(function(c) {
        const ocultar = tapa(c.x, c.z, px, pz) && c.fantasma.count < MAX_FANTASMAS;
        if (ocultar) {
            c.fantasma.setMatrixAt(c.fantasma.count, c.matriz);
            if (c.malla.instanceColor) { c.malla.getColorAt(c.i, color); c.fantasma.setColorAt(c.fantasma.count, color); }
            c.fantasma.count++;
        }
        if (ocultar !== c.oculto) {
            c.malla.setMatrixAt(c.i, ocultar ? MATRIZ_CERO : c.matriz);
            c.oculto = ocultar;
            tocadas.add(c.malla);
        }
    });
    tocadas.forEach(function(m) { m.instanceMatrix.needsUpdate = true; });
    fantasmas.forEach(function(f) {
        f.instanceMatrix.needsUpdate = true;
        if (f.instanceColor) f.instanceColor.needsUpdate = true;
    });

    objetosTapables.forEach(function(o) {
        const opacidad = tapa(o.x, o.z, px, pz) ? 0.3 : 1;
        if (o.opacidad === opacidad) return;
        o.opacidad = opacidad;
        o.grupo.traverse(function(m) {
            if (!m.material || m.isSprite) return;
            m.material.transparent = opacidad < 1;
            m.material.opacity = opacidad;
            m.material.depthWrite = opacidad === 1;
        });
    });
}

// Agua: baldosas azules que brillan un poco
let materialAgua = null;
function construirAgua(m, filas, columnas) {
    if (!m.terreno) return;
    const lista = [];
    for (let f = 0; f < filas; f++) {
        for (let k = 0; k < columnas; k++) if (m.terreno[f][k] === "~") lista.push([k, f]);
    }
    if (!lista.length) return;
    materialAgua = new THREE.MeshStandardMaterial({
        color: 0x2a6fb0, emissive: 0x0d3b66, emissiveIntensity: 0.6,
        roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85
    });
    const agua = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), materialAgua, lista.length);
    const matriz = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    lista.forEach(function(p, i) {
        matriz.compose(new THREE.Vector3(p[0] + 0.5, 0.03, p[1] + 0.5), q, new THREE.Vector3(1, 1, 1));
        agua.setMatrixAt(i, matriz);
    });
    agua.receiveShadow = true;
    grupoMundo.add(agua);
}

// Mapa fijo de reserva (si el servidor no pudiera generar uno): suelo verde y bloques en el paso
function construirMapaSencillo(m) {
    const columnas = m.ancho / 32, filas = m.alto / 32;
    const suelo = new THREE.Mesh(new THREE.PlaneGeometry(columnas, filas),
        new THREE.MeshStandardMaterial({ color: COLOR_SUELO.b }));
    suelo.rotation.x = -Math.PI / 2;
    suelo.position.set(columnas / 2, 0, filas / 2);
    suelo.receiveShadow = true;
    grupoMundo.add(suelo);
    const arboles = [];
    const celda = m.celda || 16;
    for (let f = 0; f < m.paso.length; f += 2) {
        for (let k = 0; k < m.paso[f].length; k += 2) {
            if (m.paso[f][k] !== "1") arboles.push([(k + 1) * celda / 32, (f + 1) * celda / 32, azar(k, f, 1)]);
        }
    }
    ponerArboles(arboles, 1);
}


// ==========================================
// OBJETOS DEL MAPA (estatuas, columnas, cristales, rocas...)
// ==========================================
const MAT = {};
function material(nombre, opciones) {
    if (!MAT[nombre]) MAT[nombre] = opciones;
    return new THREE.MeshStandardMaterial(MAT[nombre]);
}

function malla(geometria, mat, x, y, z) {
    const m = new THREE.Mesh(geometria, mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
}

function ponerObjeto(o, semilla) {
    const nombre = o[0], escala = o[3] || 1;
    if (modelosListos && ponerObjetoModelo(o, semilla)) return;
    const grupo = new THREE.Group();
    const piedra = material("piedra", { color: 0x8d8a85, roughness: 0.9, flatShading: true });
    const musgo = material("musgo", { color: 0x5f7a55, roughness: 0.95, flatShading: true });

    if (/arbol/.test(nombre)) {
        const lista = [[0, 0, azar(o[1], o[2], semilla)]];
        // Un árbol suelto: se usa el mismo dibujo que el bosque, pero más grande
        const tronco = malla(new THREE.CylinderGeometry(0.14, 0.22, 1.2, 6), material("tronco", { color: 0x4a3322, roughness: 1 }), 0, 0.6, 0);
        grupo.add(tronco);
        if (/abeto/.test(nombre)) {
            grupo.add(malla(new THREE.ConeGeometry(0.85, 2.3, 7), material("abeto", { color: 0x24502e, roughness: 0.9, flatShading: true }), 0, 2.0, 0));
        } else {
            const copa = malla(new THREE.IcosahedronGeometry(1.05, 0), material("copa", { color: /claro/.test(nombre) ? 0x6f8f4a : 0x2f6b2c, roughness: 0.9, flatShading: true }), 0, 1.75, 0);
            copa.rotation.y = lista[0][2] * 6;
            grupo.add(copa);
        }
    } else if (/cristal/i.test(nombre)) {
        const mat = new THREE.MeshStandardMaterial({ color: 0x7fd8ff, emissive: 0x2a8bd8, emissiveIntensity: 1.2, roughness: 0.2, flatShading: true });
        const alto = /Alto/.test(nombre) ? 1.3 : 0.7;
        grupo.add(malla(new THREE.OctahedronGeometry(0.22, 0), mat, 0, alto * 0.5, 0));
        grupo.children[0].scale.set(1, alto * 2.2, 1);
        const otro = malla(new THREE.OctahedronGeometry(0.14, 0), mat, 0.2, 0.25, 0.1);
        otro.scale.set(1, 2, 1);
        otro.rotation.z = -0.4;
        grupo.add(otro);
        const b = spriteBrillo(0x7fd8ff, 1.4);
        b.position.y = 0.5;
        grupo.add(b);
        fuentesDeLuz.push({ x: o[1] * PX, y: 0.8, z: o[2] * PX, color: 0x6fd0ff, fuerza: 1.2 });
    } else if (/roca|piedras|escombro|pilar|cajaRocas/.test(nombre)) {
        const r = /Cumulo|pilar/.test(nombre) ? 0.6 : 0.42;
        const roca = malla(new THREE.DodecahedronGeometry(r, 0), piedra, 0, r * 0.6, 0);
        roca.scale.set(1, 0.7, 1);
        roca.rotation.y = azar(o[1], o[2], semilla) * 6;
        grupo.add(roca);
    } else if (/columna|obelisco/.test(nombre)) {
        const rota = /Rota/.test(nombre);
        const alto = /obelisco/.test(nombre) ? 2.4 : (rota ? 1.1 : 2.2);
        const geo = /obelisco/.test(nombre) ? new THREE.CylinderGeometry(0.12, 0.3, alto, 4) : new THREE.CylinderGeometry(0.24, 0.27, alto, 10);
        grupo.add(malla(geo, piedra, 0, alto / 2, 0));
        grupo.add(malla(new THREE.BoxGeometry(0.7, 0.18, 0.7), piedra, 0, 0.09, 0));
        if (!rota && !/obelisco/.test(nombre)) grupo.add(malla(new THREE.BoxGeometry(0.62, 0.16, 0.62), piedra, 0, alto, 0));
    } else if (/monje|caballero|estatua|gargola/.test(nombre)) {
        const mat = /Musgo/.test(nombre) ? musgo : piedra;
        const t = /Peq|Musgo/.test(nombre) ? 0.6 : 1;
        grupo.add(malla(new THREE.BoxGeometry(0.6 * t, 0.3 * t, 0.6 * t), mat, 0, 0.15 * t, 0));
        grupo.add(malla(new THREE.CylinderGeometry(0.18 * t, 0.26 * t, 0.9 * t, 8), mat, 0, 0.75 * t, 0));
        grupo.add(malla(new THREE.SphereGeometry(0.17 * t, 10, 8), mat, 0, 1.35 * t, 0));
        if (/gargola/.test(nombre)) {
            const ala = malla(new THREE.BoxGeometry(0.9, 0.35, 0.06), mat, 0, 1.05, -0.12);
            grupo.add(ala);
        }
    } else if (/ataud|lapida|banco/.test(nombre)) {
        if (/ataud/.test(nombre)) grupo.add(malla(new THREE.BoxGeometry(0.5, 0.35, 1.1), material("madera", { color: 0x3b2a20, roughness: 0.8 }), 0, 0.18, 0));
        else if (/lapida/.test(nombre)) grupo.add(malla(new THREE.BoxGeometry(1.2, 0.8, 0.25), piedra, 0, 0.4, 0));
        else grupo.add(malla(new THREE.BoxGeometry(1.5, 0.35, 0.5), piedra, 0, 0.18, 0));
    } else if (/tronco/.test(nombre)) {
        const t = malla(new THREE.CylinderGeometry(0.28, 0.32, 1.8, 8), material("tronco", { color: 0x4a3322, roughness: 1 }), 0, 0.3, 0);
        t.rotation.z = Math.PI / 2;
        grupo.add(t);
    } else if (/arbusto/.test(nombre)) {
        grupo.add(malla(new THREE.IcosahedronGeometry(0.5, 0), material("arbusto", { color: 0x356e2f, roughness: 1, flatShading: true }), 0, 0.35, 0));
    } else {
        return;      // el resto (círculos, grietas...) no hace falta en 3D
    }
    grupo.position.set(o[1] * PX, 0, o[2] * PX);
    grupo.scale.setScalar(escala);
    if (/arbol|columna|obelisco|monje|caballero|gargola|estatua/.test(nombre)) {
        objetosTapables.push({ grupo: grupo, x: o[1] * PX, z: o[2] * PX, opacidad: 1 });
    }
    if (o[4] === 1) grupo.rotation.y = Math.PI;
    grupoMundo.add(grupo);
}

function ponerAntorcha(x, y) {
    const grupo = new THREE.Group();
    grupo.add(malla(new THREE.CylinderGeometry(0.05, 0.07, 1, 6), material("tronco", { color: 0x4a3322, roughness: 1 }), 0, 0.5, 0));
    const llama = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb347 }));
    llama.position.y = 1.08;
    llama.scale.set(1, 1.6, 1);
    grupo.add(llama);
    const brillo = spriteBrillo(0xff9a3c, 1.6);
    brillo.position.y = 1.1;
    grupo.add(brillo);
    grupo.position.set(x * PX, 0, y * PX);
    grupo.userData.llama = brillo;
    grupoMundo.add(grupo);
    fuentesDeLuz.push({ x: x * PX, y: 1.2, z: y * PX, color: 0xff9a3c, fuerza: 2.2, antorcha: brillo });
}


// ==========================================
// JUGADORES
// ==========================================
function crearJugador(j) {
    if (modelosListos) return crearJugadorModelo(j);
    const grupo = new THREE.Group();
    const color = colorCss(j.color);
    const ropa = new THREE.MeshStandardMaterial({ color: color, roughness: 0.7 });
    const piel = new THREE.MeshStandardMaterial({ color: 0xf0c08c, roughness: 0.8 });
    const oscuro = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.9 });

    const cuerpo = new THREE.Group();          // lo que se balancea al andar
    grupo.add(cuerpo);
    cuerpo.add(malla(new THREE.CapsuleGeometry(0.22, 0.32, 4, 10), ropa, 0, 0.5, 0));
    cuerpo.add(malla(new THREE.SphereGeometry(0.2, 14, 10), piel, 0, 0.98, 0));
    // Capucha y mochila del color del jugador
    const capucha = malla(new THREE.ConeGeometry(0.22, 0.32, 10), ropa, 0, 1.2, -0.02);
    cuerpo.add(capucha);
    cuerpo.add(malla(new THREE.BoxGeometry(0.28, 0.3, 0.14), oscuro, 0, 0.6, -0.24));
    // Ojos: dicen hacia dónde mira
    const ojoMat = new THREE.MeshBasicMaterial({ color: 0x1a1a2a });
    cuerpo.add(new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 4), ojoMat).translateX(-0.07).translateY(1.0).translateZ(0.18));
    cuerpo.add(new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 4), ojoMat).translateX(0.07).translateY(1.0).translateZ(0.18));
    // Piernas
    const piernaI = malla(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 6), oscuro, -0.09, 0.15, 0);
    const piernaD = malla(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 6), oscuro, 0.09, 0.15, 0);
    grupo.add(piernaI, piernaD);

    // Luciérnaga que le acompaña
    const luciernaga = new THREE.Group();
    luciernaga.add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color: 0xfff3a0 })));
    luciernaga.add(spriteBrillo(0xffe58a, 0.7));
    grupo.add(luciernaga);

    // Nombre encima
    const esYo = j.id === socket.id;
    const nombre = spriteTexto(j.nombre, esYo ? "#FFE58A" : "#F5F0E1", 26);
    nombre.position.y = 1.75;
    grupo.add(nombre);

    // Corona (si va ganando) y estrellas (si está bloqueado)
    const corona = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.12, 5, 1, true),
        new THREE.MeshStandardMaterial({ color: 0xf2c14e, emissive: 0x9a6a10, emissiveIntensity: 0.8, metalness: 0.6, roughness: 0.3, side: THREE.DoubleSide }));
    corona.position.y = 1.42;
    corona.visible = false;
    cuerpo.add(corona);
    const estrellas = new THREE.Group();
    for (let i = 0; i < 3; i++) estrellas.add(spriteBrillo(0xffe58a, 0.28));
    estrellas.position.y = 1.4;
    grupo.add(estrellas);

    // Sombra redonda debajo (se ve aunque la luna no dé sombra)
    const sombra = new THREE.Mesh(new THREE.CircleGeometry(0.3, 16),
        new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    sombra.rotation.x = -Math.PI / 2;
    sombra.position.y = 0.02;
    grupo.add(sombra);

    grupoVivo.add(grupo);
    return { grupo, cuerpo, piernaI, piernaD, luciernaga, corona, estrellas, giro: 0, nombre: j.nombre };
}

function actualizarJugadores(tiempo, segundos) {
    const vistos = new Set();
    const lider = buscarLider();
    jugadoresJuego.forEach(function(j) {
        vistos.add(j.id);
        let p = jugadores3d.get(j.id);
        if (!p) { p = crearJugador(j); jugadores3d.set(j.id, p); }
        p.grupo.position.set(j.x * PX, 0, j.y * PX);

        // Hacia dónde mira: la dirección en la que se mueve
        if (j.destinoX !== undefined) {
            const dx = j.destinoX - j.x, dy = j.destinoY - j.y;
            if (Math.hypot(dx, dy) > 1.5) p.giro = Math.atan2(dx, dy);
        }
        let diferencia = p.giro - p.grupo.rotation.y;
        diferencia = Math.atan2(Math.sin(diferencia), Math.cos(diferencia));
        p.grupo.rotation.y += diferencia * 0.25;

        const anda = j.andando && !j.bloqueado;
        if (p.mixer) {
            // Personaje animado: anda o espera
            const quiere = anda ? p.acciones.walk : p.acciones.idle;
            if (quiere && p.accionActual !== quiere) {
                quiere.reset().fadeIn(0.15).play();
                if (p.accionActual) p.accionActual.fadeOut(0.15);
                p.accionActual = quiere;
            }
            p.mixer.update(segundos);
        }
        // Al andar: balanceo y piernas (solo el explorador de formas sencillas)
        const paso = (j.recorrido || 0) / 9;
        if (!p.mixer) {
            p.cuerpo.position.y = anda ? Math.abs(Math.sin(paso)) * 0.06 : 0;
            p.cuerpo.rotation.x = anda ? 0.12 : 0;
            p.piernaI.rotation.x = anda ? Math.sin(paso) * 0.6 : 0;
            p.piernaD.rotation.x = anda ? -Math.sin(paso) * 0.6 : 0;
        }

        // Luciérnaga dando vueltas alrededor de la cabeza
        const a = tiempo / 600 + (j.color || 1);
        p.luciernaga.position.set(Math.cos(a) * 0.45, 1.25 + Math.sin(tiempo / 300) * 0.1, Math.sin(a) * 0.45);

        p.corona.visible = j === lider;
        p.estrellas.visible = j.bloqueado === true;
        if (j.id === socket.id) {
            if (j.bloqueado && !estabaBloqueado) temblor = 1;
            estabaBloqueado = j.bloqueado === true;
        }
        if (j.bloqueado) {
            p.estrellas.children.forEach(function(s, i) {
                const b = tiempo / 250 + i * Math.PI * 2 / 3;
                s.position.set(Math.cos(b) * 0.35, Math.sin(b * 2) * 0.05, Math.sin(b) * 0.35);
            });
        }
    });
    jugadores3d.forEach(function(p, id) {
        if (vistos.has(id)) return;
        grupoVivo.remove(p.grupo);
        vaciarGrupo(p.grupo);
        jugadores3d.delete(id);
    });
}


// ==========================================
// LUCES RECOGIBLES, CRISTAL, DESTELLOS Y "+100"
// ==========================================
function crearLuz(l) {
    const grupo = new THREE.Group();
    const color = l.especial ? 0x78c8ff : 0xffd66b;
    grupo.add(new THREE.Mesh(new THREE.SphereGeometry(l.especial ? 0.17 : 0.12, 12, 8), new THREE.MeshBasicMaterial({ color: color })));
    grupo.add(spriteBrillo(color, l.especial ? 1.8 : 1.25));
    grupo.position.set(l.x * PX, 0.55, l.y * PX);
    grupoVivo.add(grupo);
    return grupo;
}

function actualizarLuces(tiempo) {
    const vistas = new Set();
    luces.forEach(function(l) {
        vistas.add(l.id);
        let g = luces3d.get(l.id);
        if (!g) { g = crearLuz(l); luces3d.set(l.id, g); }
        g.position.y = 0.55 + Math.sin(tiempo / 400 + l.id) * 0.1;
        const pulso = 1 + Math.sin(tiempo / 250 + l.id) * 0.12;
        g.children[1].scale.setScalar((l.especial ? 1.8 : 1.25) * pulso);
    });
    luces3d.forEach(function(g, id) {
        if (vistas.has(id)) return;
        grupoVivo.remove(g);
        vaciarGrupo(g);
        luces3d.delete(id);
    });
}

function actualizarCristal(tiempo) {
    const tipo = cristal && TIPOS_CRISTAL[cristal.tipo];
    if (!tipo) {
        if (cristal3d) { grupoVivo.remove(cristal3d); vaciarGrupo(cristal3d); cristal3d = null; }
        return;
    }
    if (!cristal3d || cristal3d.userData.id !== cristal.id) {
        if (cristal3d) { grupoVivo.remove(cristal3d); vaciarGrupo(cristal3d); }
        const color = colorRgb(tipo.color);
        cristal3d = new THREE.Group();
        const gema = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0),
            new THREE.MeshStandardMaterial({ color: color, emissive: color, emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.2, flatShading: true }));
        gema.scale.set(1, 1.5, 1);
        gema.castShadow = true;
        cristal3d.add(gema);
        cristal3d.add(spriteBrillo(color, 2.2));
        cristal3d.userData.id = cristal.id;
        cristal3d.userData.color = color;
        grupoVivo.add(cristal3d);
    }
    cristal3d.position.set(cristal.x * PX, 0.75 + Math.sin(tiempo / 350) * 0.12, cristal.y * PX);
    cristal3d.children[0].rotation.y = tiempo / 500;
}

// Flecha que gira alrededor de tu explorador y señala el cristal especial
// cuando está lejos (si está cerca ya se ve en pantalla).
const DISTANCIA_FLECHA = 6;     // unidades (baldosas): más cerca, no hace falta
let flecha = null;
function crearFlecha() {
    flecha = new THREE.Group();
    const forma = new THREE.Shape();
    forma.moveTo(0, 0.42);
    forma.lineTo(0.26, 0);
    forma.lineTo(0.1, 0);
    forma.lineTo(0.1, -0.22);
    forma.lineTo(-0.1, -0.22);
    forma.lineTo(-0.1, 0);
    forma.lineTo(-0.26, 0);
    forma.closePath();
    const geo = new THREE.ExtrudeGeometry(forma, { depth: 0.06, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);                 // tumbada en el suelo, apuntando hacia -z
    geo.translate(0, 0, 0);
    const punta = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false }));
    punta.renderOrder = 5;
    flecha.add(punta);
    const brillo = spriteBrillo(0xffffff, 0.9);
    brillo.position.y = 0.05;
    flecha.add(brillo);
    flecha.scale.setScalar(1.7);
    flecha.visible = false;
    grupoVivo.add(flecha);
}

function actualizarFlecha(tiempo) {
    if (!flecha) crearFlecha();
    const yo = buscarYo();
    if (!yo || !cristal3d) { flecha.visible = false; return; }
    const px = yo.x * PX, pz = yo.y * PX;
    const dx = cristal3d.position.x - px, dz = cristal3d.position.z - pz;
    const distancia = Math.hypot(dx, dz);
    if (distancia < DISTANCIA_FLECHA) { flecha.visible = false; return; }
    flecha.visible = true;
    const angulo = Math.atan2(dx, dz);         // 0 = hacia +z
    const radio = 1.3 + Math.sin(tiempo / 180) * 0.1;   // late para llamar la atención
    flecha.position.set(px + Math.sin(angulo) * radio, 0.12, pz + Math.cos(angulo) * radio);
    flecha.rotation.y = angulo + Math.PI;      // la forma apunta a -z
    const color = cristal3d.userData.color;
    flecha.children[0].material.color.copy(color);
    flecha.children[1].material.color.copy(color);
}

function actualizarDestellos(tiempo) {
    destellos = destellos.filter(function(d) { return tiempo - (d.inicio || tiempo) < DURACION_DESTELLO; });
    const vivos = new Set(destellos);
    destellos.forEach(function(d) {
        if (!d.inicio) d.inicio = tiempo;
        let anillo = anillos.get(d);
        if (!anillo) {
            anillo = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40),
                new THREE.MeshBasicMaterial({ color: 0xfff1b0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
            anillo.rotation.x = -Math.PI / 2;
            anillo.position.set(d.x * PX, 0.08, d.y * PX);
            grupoVivo.add(anillo);
            anillos.set(d, anillo);
        }
        const avance = (tiempo - d.inicio) / DURACION_DESTELLO;
        anillo.scale.setScalar((10 + avance * 50) * PX);
        anillo.material.opacity = 1 - avance;
    });
    anillos.forEach(function(anillo, d) {
        if (vivos.has(d)) return;
        grupoVivo.remove(anillo);
        vaciarGrupo(anillo);
        anillos.delete(d);
    });
}

function actualizarTextos(tiempo) {
    textosPuntos = textosPuntos.filter(function(t) { return tiempo - (t.inicio || tiempo) < DURACION_TEXTO; });
    const vivos = new Set(textosPuntos);
    textosPuntos.forEach(function(t) {
        if (!t.inicio) t.inicio = tiempo;
        let s = textos3d.get(t);
        if (!s) {
            s = spriteTexto(t.texto, t.color || (t.especial ? "#9FDBFF" : "#FFD86B"), t.tamano || 24);
            grupoVivo.add(s);
            textos3d.set(t, s);
            s.userData.base = s.scale.clone();
            lanzarChispas(t.x * PX, t.y * PX, t.color || (t.especial ? "#9FDBFF" : "#FFD86B"));
        }
        const avance = (tiempo - t.inicio) / DURACION_TEXTO;
        const salto = avance < 0.15 ? 1 + (avance / 0.15) * 0.35 : (avance < 0.3 ? 1.35 - ((avance - 0.15) / 0.15) * 0.35 : 1);
        s.scale.copy(s.userData.base).multiplyScalar(salto * 1.4);
        s.position.set(t.x * PX, 1.4 + avance * 1.2, t.y * PX);
        s.material.opacity = avance < 0.6 ? 1 : 1 - (avance - 0.6) / 0.4;
    });
    textos3d.forEach(function(s, t) {
        if (vivos.has(t)) return;
        grupoVivo.remove(s);
        vaciarGrupo(s);
        textos3d.delete(t);
    });
}


// ==========================================
// LUCES DE COLORES CERCANAS Y CÁMARA
// ==========================================
function repartirLuces(tiempo) {
    const fuentes = [];
    const yo = buscarYo();
    if (yo) fuentes.push({ x: yo.x * PX, y: 1.4, z: yo.y * PX, color: 0xffe58a, fuerza: 2.4, alcance: 7 });
    luces.forEach(function(l) {
        fuentes.push({ x: l.x * PX, y: 0.7, z: l.y * PX, color: l.especial ? 0x78c8ff : 0xffd66b, fuerza: l.especial ? 2.2 : 1.5 });
    });
    if (cristal3d) fuentes.push({ x: cristal3d.position.x, y: 1, z: cristal3d.position.z, color: cristal3d.userData.color, fuerza: 2.5 });
    fuentesDeLuz.forEach(function(f) { fuentes.push(f); });

    const cx = objetivoCamara.x, cz = objetivoCamara.z;
    fuentes.forEach(function(f) { f.distancia = (f.x - cx) * (f.x - cx) + (f.z - cz) * (f.z - cz) - (f.alcance ? 1000 : 0); });
    fuentes.sort(function(a, b) { return a.distancia - b.distancia; });

    poolLuces.forEach(function(l, i) {
        const f = fuentes[i];
        if (!f) { l.intensity = 0; return; }
        l.position.set(f.x, f.y, f.z);
        l.color.setHex(typeof f.color === "number" ? f.color : f.color.getHex());
        l.distance = f.alcance || 5;
        l.intensity = f.fuerza * (f.antorcha ? 0.85 + Math.sin(tiempo / 90 + f.x) * 0.15 : 1);
    });

    // Las llamas de las antorchas parpadean
    fuentesDeLuz.forEach(function(f) {
        if (f.antorcha) f.antorcha.scale.setScalar(1.5 + Math.sin(tiempo / 70 + f.z * 3) * 0.15);
    });
    if (materialAgua) materialAgua.emissiveIntensity = 0.5 + Math.sin(tiempo / 700) * 0.15;
}

function moverCamara3d(segundos) {
    const yo = buscarYo();
    const meta = yo ? new THREE.Vector3(yo.x * PX, 0, yo.y * PX)
        : new THREE.Vector3(mapaConstruido.ancho * PX / 2, 0, mapaConstruido.alto * PX / 2);
    if (!camaraLista) { objetivoCamara.copy(meta); camaraLista = true; }
    objetivoCamara.lerp(meta, 1 - Math.exp(-6 * segundos));

    // Zoom de juego.js (0,75x a 2x): más zoom = cámara más cerca
    const distancia = 16 / zoom;
    camara.position.set(objetivoCamara.x, objetivoCamara.y + distancia * 0.82, objetivoCamara.z + distancia * 0.58);
    camara.lookAt(objetivoCamara.x, 0.4, objetivoCamara.z);
    if (temblor > 0) {
        // Desplazamiento proporcional a temblor² (se calma enseguida)
        const fuerza = temblor * temblor * 0.35 * (REDUCIR_MOVIMIENTO ? 0.3 : 1);
        camara.position.x += (Math.random() - 0.5) * fuerza;
        camara.position.y += (Math.random() - 0.5) * fuerza;
        temblor = Math.max(0, temblor - segundos * 2.2);
    }
    escena.fog.near = distancia * 1.3;
    escena.fog.far = distancia * 3;

    // La luna y su sombra siguen a la cámara
    luna.position.set(objetivoCamara.x - 8, 18, objetivoCamara.z - 5);
    luna.target.position.copy(objetivoCamara);
}

function ajustarTamano() {
    const ancho = lienzo.clientWidth, alto = lienzo.clientHeight;
    if (!ancho || !alto) return;
    const actual = renderer.getSize(new THREE.Vector2());
    if (actual.x === ancho && actual.y === alto) return;
    renderer.setSize(ancho, alto, false);
    camara.aspect = ancho / alto;
    camara.updateProjectionMatrix();
}


// ==========================================
// LO QUE LLAMA juego.js EN CADA FOTOGRAMA
// ==========================================
function dibujar(tiempo, segundos) {
    if (!mapa) return;
    preparar();
    if (mapaConstruido !== mapa) {
        // Partida nueva: fuera los jugadores y luces de la anterior
        [jugadores3d, luces3d, anillos, textos3d].forEach(function(lista) {
            lista.forEach(function(o) { const g = o.grupo || o; grupoVivo.remove(g); vaciarGrupo(g); });
            lista.clear();
        });
        construirMapa(mapa);
    }
    ajustarTamano();
    actualizarJugadores(tiempo, segundos);
    actualizarLuces(tiempo);
    actualizarCristal(tiempo);
    actualizarFlecha(tiempo);
    actualizarDestellos(tiempo);
    actualizarTextos(tiempo);
    moverCamara3d(segundos);
    repartirLuces(tiempo);
    revisarTapados();
    moverLucesAire(tiempo);
    moverChispas(tiempo, segundos);
    vigilarFps(tiempo);
    renderer.render(escena, camara);
}

// ==========================================
// MODELOS DE KENNEY
// ==========================================
function cargarModelos() {
    if (cargandoModelos) return;
    cargandoModelos = true;
    const cargador = new GLTFLoader();
    const tareas = MODELOS_NATURALEZA.map(function(n) {
        return cargador.loadAsync(RUTA_MODELOS + "naturaleza/" + n + ".glb").then(function(g) { colorearNaturaleza(g.scene); MODELOS[n] = g; });
    }).concat(PERSONAJES.map(function(n) {
        return cargador.loadAsync(RUTA_MODELOS + "personajes/" + n + ".glb").then(function(g) { MODELOS[n] = g; });
    }));
    Promise.all(tareas).then(function() {
        modelosListos = true;
        mapaConstruido = null;        // se rehace el mundo con los modelos
    }).catch(function(error) {
        console.warn("No se han podido cargar los modelos 3D; se usan formas sencillas.", error);
    });
}

// Los colores de Kenney son muy turquesa; de noche se ven azules. Los pasamos
// a los verdes y marrones del bosque de LUMI.
const COLORES_BOSQUE = {
    leafsGreen: 0x3f8a3a, leafsDark: 0x2b6635, grass: 0x4c9a3a,
    woodBark: 0x7a5236, woodBarkDark: 0x5e4030, dirt: 0x7a5a3a,
    stone: 0x9ea6a8, stoneDark: 0x7c8487
};
function colorearNaturaleza(escenaModelo) {
    escenaModelo.traverse(function(o) {
        if (!o.isMesh) return;
        (Array.isArray(o.material) ? o.material : [o.material]).forEach(function(m) {
            if (COLORES_BOSQUE[m.name] !== undefined) m.color.setHex(COLORES_BOSQUE[m.name]);
            m.roughness = 0.9;
            m.metalness = 0;
        });
    });
}

// Piezas (geometría + material) de un modelo, ya a la altura pedida y con la base en y = 0
const piezasGuardadas = {};
function piezasDe(nombre, alto) {
    const clave = nombre + "@" + alto;
    if (piezasGuardadas[clave]) return piezasGuardadas[clave];
    const escenaModelo = MODELOS[nombre].scene;
    escenaModelo.updateMatrixWorld(true);
    const caja = new THREE.Box3().setFromObject(escenaModelo);
    const e = alto / Math.max(0.01, caja.max.y - caja.min.y);
    const ajuste = new THREE.Matrix4().makeScale(e, e, e)
        .multiply(new THREE.Matrix4().makeTranslation(-(caja.min.x + caja.max.x) / 2, -caja.min.y, -(caja.min.z + caja.max.z) / 2));
    const piezas = [];
    escenaModelo.traverse(function(o) {
        if (!o.isMesh) return;
        const g = o.geometry.clone();
        g.applyMatrix4(o.matrixWorld);
        g.applyMatrix4(ajuste);
        piezas.push({ geometria: g, material: o.material, ancho: (caja.max.x - caja.min.x) * e });
    });
    piezasGuardadas[clave] = piezas;
    return piezas;
}

// Muchas copias de un modelo con pocas llamadas de dibujo (una InstancedMesh por pieza).
// lista: [x, z, azar]. opciones: tapable, girar, variar (± tamaño), anchoMin
function ponerInstancias(nombre, alto, lista, opciones) {
    if (!lista.length || !MODELOS[nombre]) return;
    opciones = opciones || {};
    const piezas = piezasDe(nombre, alto);
    let escalaBase = 1;
    if (opciones.anchoMin && piezas[0] && piezas[0].ancho < opciones.anchoMin) escalaBase = opciones.anchoMin / piezas[0].ancho;
    const matriz = new THREE.Matrix4(), q = new THREE.Quaternion(), eje = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3(), esc = new THREE.Vector3();
    piezas.forEach(function(pieza) {
        const malla = new THREE.InstancedMesh(pieza.geometria, pieza.material, lista.length);
        lista.forEach(function(a, i) {
            const t = escalaBase * (1 + ((a[2] * 7.31) % 1 - 0.5) * (opciones.variar || 0));
            q.setFromAxisAngle(eje, opciones.girar ? a[2] * Math.PI * 2 : 0);
            matriz.compose(pos.set(a[0], 0, a[1]), q, esc.set(t, t, t));
            malla.setMatrixAt(i, matriz);
        });
        malla.castShadow = true;
        malla.receiveShadow = true;
        malla.userData.compartido = true;
        grupoMundo.add(malla);
        if (opciones.tapable) registrarTapables(malla, lista);
    });
}

// Una copia suelta de un modelo (con sus propios materiales, para poder hacerla transparente)
function copiaModelo(nombre, alto) {
    const grupo = new THREE.Group();
    piezasDe(nombre, alto).forEach(function(p) {
        const m = new THREE.Mesh(p.geometria, p.material.clone());
        m.castShadow = true;
        m.receiveShadow = true;
        m.userData.geometriaCompartida = true;
        grupo.add(m);
    });
    return grupo;
}

// Objetos del mapa con modelo de Kenney. Devuelve false si no hay modelo para ese objeto.
function ponerObjetoModelo(o, semilla) {
    const nombre = o[0], r = azar(o[1], o[2], semilla);
    let grupo = null;
    if (/arbol/.test(nombre)) {
        if (/abeto/.test(nombre)) grupo = copiaModelo(r < 0.5 ? "tree_pineTallA" : "tree_pineDefaultA", 3.3);
        else if (/claro/.test(nombre)) grupo = copiaModelo("tree_oak", 3.0);
        else grupo = copiaModelo(r < 0.5 ? "tree_detailed" : "tree_default", 3.1);
    } else if (/pilar|rocaCumulo/.test(nombre)) {
        grupo = copiaModelo("rock_tallA", 1.2);
    } else if (/roca|piedras|escombro|cajaRocas/.test(nombre)) {
        grupo = copiaModelo(r < 0.5 ? "rock_largeA" : "rock_largeC", 0.45);
    } else if (/columnaRota/.test(nombre)) {
        grupo = copiaModelo("statue_columnDamaged", 1.4);
    } else if (/columna/.test(nombre)) {
        grupo = copiaModelo("statue_column", 2.3);
    } else if (/monje|caballero|estatua|gargola/.test(nombre)) {
        const t = /Peq|Musgo/.test(nombre) ? 0.65 : 1;
        grupo = new THREE.Group();
        grupo.add(copiaModelo("statue_block", 0.5 * t));
        const cabeza = copiaModelo("statue_head", 1.1 * t);
        cabeza.position.y = 0.5 * t;
        grupo.add(cabeza);
    } else if (/tronco/.test(nombre)) {
        grupo = copiaModelo("log_large", 0.5);
    } else if (/arbusto/.test(nombre)) {
        grupo = copiaModelo("plant_bushDetailed", 0.6);
    } else {
        return false;          // cristales, ataúdes, lápidas...: formas sencillas
    }
    grupo.position.set(o[1] * PX, 0, o[2] * PX);
    grupo.scale.setScalar(o[3] || 1);
    grupo.rotation.y = r * Math.PI * 2;
    grupoMundo.add(grupo);
    if (/arbol|columna|monje|caballero|gargola|estatua/.test(nombre)) {
        objetosTapables.push({ grupo: grupo, x: o[1] * PX, z: o[2] * PX, opacidad: 1 });
    }
    return true;
}

// Hierba, flores y setas pequeñas sobre el suelo (donde el mapa pone «detalles»)
function ponerPlantasSuelo(m, semilla) {
    if (!modelosListos) return;
    const grupos = {};
    function anadir(nombre, x, z, r) { (grupos[nombre] = grupos[nombre] || []).push([x, z, r]); }
    (m.detalles || []).forEach(function(d) {
        const x = d[1] * PX, z = d[2] * PX, r = azar(d[1], d[2], semilla);
        if (/flor/i.test(d[0])) anadir(["flower_purpleA", "flower_redA", "flower_yellowA"][Math.floor(r * 3)], x, z, r);
        else if (/seta/i.test(d[0])) anadir(r < 0.5 ? "mushroom_redGroup" : "mushroom_tan", x, z, r);
        else if (/hierba|helecho|tocon/i.test(d[0])) anadir(["grass", "grass_large", "grass_leafs"][Math.floor(r * 3)], x, z, r);
    });
    // Un poco más de hierba en los claros del bosque y del jardín
    for (let f = 0; f < m.baldosas.length; f++) {
        for (let k = 0; k < m.baldosas[f].length; k++) {
            const letra = m.baldosas[f][k];
            if (letra !== "b" && letra !== "j") continue;
            if (m.terreno && m.terreno[f][k] !== ".") continue;
            const r = azar(k * 3, f * 5, semilla + 11);
            if (r < 0.22) anadir(r < 0.08 ? "grass_large" : "grass", k + 0.2 + r * 2.5, f + 0.3 + (r * 7) % 0.5, r);
            else if (letra === "j" && r < 0.3) anadir("flower_yellowA", k + 0.5, f + 0.5, r);
        }
    }
    const altos = { grass: 0.3, grass_large: 0.35, grass_leafs: 0.25, flower_purpleA: 0.35, flower_redA: 0.4, flower_yellowA: 0.3,
        mushroom_redGroup: 0.3, mushroom_tan: 0.22 };
    Object.keys(grupos).forEach(function(n) { ponerInstancias(n, altos[n] || 0.3, grupos[n], { girar: true, variar: 0.4 }); });
}

// Explorador animado (Kenney Mini Characters). Un anillo de su color en los pies.
let altoOriginalPersonaje = {};
function crearJugadorModelo(j) {
    const grupo = new THREE.Group();
    const nombreModelo = PERSONAJES[((j.color || 1) - 1) % PERSONAJES.length];
    const gltf = MODELOS[nombreModelo];
    const personaje = SkeletonUtils.clone(gltf.scene);
    if (!altoOriginalPersonaje[nombreModelo]) {
        const caja = new THREE.Box3().setFromObject(gltf.scene);
        altoOriginalPersonaje[nombreModelo] = Math.max(0.01, caja.max.y - caja.min.y);
    }
    personaje.scale.setScalar(ALTO_PERSONAJE / altoOriginalPersonaje[nombreModelo]);
    personaje.traverse(function(o) {
        if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
        o.userData.compartido = true;
    });
    grupo.add(personaje);

    const mixer = new THREE.AnimationMixer(personaje);
    const acciones = {};
    ["idle", "walk"].forEach(function(n) {
        const clip = THREE.AnimationClip.findByName(gltf.animations, n);
        if (clip) acciones[n] = mixer.clipAction(clip);
    });
    if (acciones.walk) acciones.walk.timeScale = 1.4;

    // Anillo del color del jugador
    const anillo = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.4, 28),
        new THREE.MeshBasicMaterial({ color: colorCss(j.color), transparent: true, opacity: 0.85, depthWrite: false }));
    anillo.rotation.x = -Math.PI / 2;
    anillo.position.y = 0.03;
    grupo.add(anillo);

    const luciernaga = new THREE.Group();
    luciernaga.add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color: 0xfff3a0 })));
    luciernaga.add(spriteBrillo(0xffe58a, 0.7));
    grupo.add(luciernaga);

    const esYo = j.id === socket.id;
    const nombre = spriteTexto(j.nombre, esYo ? "#FFE58A" : "#F5F0E1", 26);
    nombre.position.y = ALTO_PERSONAJE + 0.55;
    grupo.add(nombre);

    const corona = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.12, 5, 1, true),
        new THREE.MeshStandardMaterial({ color: 0xf2c14e, emissive: 0x9a6a10, emissiveIntensity: 0.8, metalness: 0.6, roughness: 0.3, side: THREE.DoubleSide }));
    corona.position.y = ALTO_PERSONAJE + 0.2;
    corona.visible = false;
    grupo.add(corona);
    const estrellas = new THREE.Group();
    for (let i = 0; i < 3; i++) estrellas.add(spriteBrillo(0xffe58a, 0.28));
    estrellas.position.y = ALTO_PERSONAJE + 0.15;
    grupo.add(estrellas);

    const sombra = new THREE.Mesh(new THREE.CircleGeometry(0.3, 16),
        new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }));
    sombra.rotation.x = -Math.PI / 2;
    sombra.position.y = 0.02;
    grupo.add(sombra);

    grupoVivo.add(grupo);
    return { grupo, cuerpo: personaje, luciernaga, corona, estrellas, giro: 0, nombre: j.nombre,
        mixer, acciones, accionActual: null };
}

// ==========================================
// LUCIÉRNAGAS, CHISPAS
// ==========================================
const REDUCIR_MOVIMIENTO = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const NUM_LUCIERNAGAS = ES_TACTIL ? 70 : 140;
const ZONA_LUCIERNAGAS = 22;              // lado del cuadrado (alrededor de la cámara) en el que vuelan

function crearLucesAire() {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(NUM_LUCIERNAGAS * 3);
    const semillas = [];
    for (let i = 0; i < NUM_LUCIERNAGAS; i++) {
        semillas.push({ x: Math.random(), z: Math.random(), y: 0.4 + Math.random() * 2.2, fase: Math.random() * 6.28, vel: 0.3 + Math.random() * 0.5 });
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    lucesAire = new THREE.Points(geo, new THREE.PointsMaterial({
        map: TEXTURA_BRILLO, color: 0xfff09a, size: 0.32, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false
    }));
    lucesAire.userData.semillas = semillas;
    lucesAire.frustumCulled = false;
    escena.add(lucesAire);
    if (calidadBaja) lucesAire.geometry.setDrawRange(0, Math.floor(NUM_LUCIERNAGAS / 2));
}

function moverLucesAire(tiempo) {
    if (!lucesAire) crearLucesAire();
    const pos = lucesAire.geometry.attributes.position;
    const L = ZONA_LUCIERNAGAS;
    const s = tiempo / 1000;
    lucesAire.userData.semillas.forEach(function(q, i) {
        // Cada luciérnaga tiene un sitio fijo en el mundo que se repite cada L
        // unidades: al moverse la cámara van apareciendo otras, sin saltos.
        let x = q.x * L + Math.sin(s * q.vel + q.fase) * 0.8;
        let z = q.z * L + Math.cos(s * q.vel * 0.8 + q.fase) * 0.8;
        x = objetivoCamara.x + ((((x - objetivoCamara.x) % L) + L * 1.5) % L) - L / 2;
        z = objetivoCamara.z + ((((z - objetivoCamara.z) % L) + L * 1.5) % L) - L / 2;
        pos.setXYZ(i, x, q.y + Math.sin(s * 1.3 + q.fase) * 0.25, z);
    });
    pos.needsUpdate = true;
    lucesAire.material.opacity = 0.65 + Math.sin(s * 2) * 0.2;
}

// Un pequeño estallido de chispas al recoger una luz o un cristal
function lanzarChispas(x, z, colorTexto) {
    const N = ES_TACTIL ? 14 : 24;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3);
    const vel = [];
    for (let i = 0; i < N; i++) {
        pos[i * 3] = x; pos[i * 3 + 1] = 0.6; pos[i * 3 + 2] = z;
        const a = Math.random() * Math.PI * 2, v = 1.2 + Math.random() * 1.8;
        vel.push([Math.cos(a) * v, 2 + Math.random() * 2.5, Math.sin(a) * v]);
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const puntos = new THREE.Points(geo, new THREE.PointsMaterial({
        map: TEXTURA_BRILLO, color: new THREE.Color(colorTexto), size: 0.28, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false
    }));
    puntos.frustumCulled = false;
    grupoVivo.add(puntos);
    chispas.push({ puntos: puntos, vel: vel, inicio: null });
}

const DURACION_CHISPAS = 700;
function moverChispas(tiempo, segundos) {
    for (let k = chispas.length - 1; k >= 0; k--) {
        const c = chispas[k];
        if (c.inicio === null) c.inicio = tiempo;
        const avance = (tiempo - c.inicio) / DURACION_CHISPAS;
        if (avance >= 1) {
            grupoVivo.remove(c.puntos);
            c.puntos.geometry.dispose();
            c.puntos.material.dispose();
            chispas.splice(k, 1);
            continue;
        }
        const pos = c.puntos.geometry.attributes.position;
        c.vel.forEach(function(v, i) {
            v[1] -= 7 * segundos;                       // gravedad
            pos.setXYZ(i, pos.getX(i) + v[0] * segundos, Math.max(0.05, pos.getY(i) + v[1] * segundos), pos.getZ(i) + v[2] * segundos);
        });
        pos.needsUpdate = true;
        c.puntos.material.opacity = 1 - avance;
    }
}

// ==========================================
// PODIO 3D (pantalla final)
// ==========================================
// Una escena pequeña aparte, encima de los nombres y puntos del podio de juego.js:
// 2.º a la izquierda, 1.º en el centro (más alto) y 3.º a la derecha, cada uno con
// su explorador. El ganador celebra; los demás esperan. Se cierra al salir del panel.
const ALTURA_PUESTO = { 1: 1.0, 2: 0.68, 3: 0.42 };
const COLOR_PUESTO = { 1: 0xf2c14e, 2: 0xc9d1e0, 3: 0xd08a4e };   // solo la medalla del bloque
const X_COLUMNA = [-1.75, 0, 1.75];      // segundo, primero, tercero
let podio3d = null;

function cerrarPodio() {
    if (!podio3d) return;
    cancelAnimationFrame(podio3d.vuelta);
    podio3d.renderer.dispose();
    podio3d.renderer.forceContextLoss();
    podio3d.lienzo.remove();
    podio3d = null;
}

// ranking: los 3 primeros con puestoPodio ya calculado (juego.js). Devuelve false si no hay modelos.
function mostrarPodio(primeros, contenedor) {
    cerrarPodio();
    if (!modelosListos || !primeros.length) return false;

    if (!TEXTURA_BRILLO) TEXTURA_BRILLO = texturaBrillo();
    const lienzoPodio = document.createElement("canvas");
    lienzoPodio.className = "podio-3d";
    contenedor.prepend(lienzoPodio);
    const r = new THREE.WebGLRenderer({ canvas: lienzoPodio, antialias: true, alpha: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.2;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;

    const e = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(32, 2.6, 0.1, 50);
    cam.position.set(0, 2.2, 7.6);
    cam.lookAt(0, 1.05, 0);
    // Luz de luna suave y un foco cálido, como un claro del bosque de noche
    e.add(new THREE.HemisphereLight(0x9fb0e0, 0x203020, 1.15));
    const foco = new THREE.SpotLight(0xffd9a0, 32, 16, 0.75, 0.9, 1.4);
    foco.position.set(0, 7, 3);
    foco.target.position.set(0, 1, 0);
    foco.castShadow = true;
    foco.shadow.mapSize.set(1024, 1024);
    e.add(foco, foco.target);
    const lateral = new THREE.DirectionalLight(0x9fb4ff, 0.6);
    lateral.position.set(-4, 3, 5);
    e.add(lateral);

    // Suelo redondo bajo el podio
    const suelo = new THREE.Mesh(new THREE.CircleGeometry(4.6, 40), new THREE.MeshStandardMaterial({ color: 0x2f5a2c, roughness: 1 }));
    suelo.rotation.x = -Math.PI / 2;
    suelo.receiveShadow = true;
    e.add(suelo);

    // Decorado del bosque: árboles detrás, arbustos a los lados, hierba y flores
    function decorado(nombre, alto, x, z, giro) {
        const g = new THREE.Group();
        piezasDe(nombre, alto).forEach(function(p) {
            const m = new THREE.Mesh(p.geometria, p.material);
            m.castShadow = true;
            m.receiveShadow = true;
            g.add(m);
        });
        g.position.set(x, 0, z);
        g.rotation.y = giro || 0;
        e.add(g);
    }
    decorado("tree_default", 3.2, -3.6, -1.9, 0.4);
    decorado("tree_oak", 2.6, -2.5, -3.0, 1.3);
    decorado("tree_pineTallA", 3.6, 3.7, -2.0, 0.2);
    decorado("tree_detailed", 2.8, 2.6, -3.1, 2.1);
    decorado("plant_bushDetailed", 0.7, -3.0, 0.4, 0.5);
    decorado("plant_bushDetailed", 0.6, 3.1, 0.5, 1.8);
    decorado("rock_largeA", 0.35, -2.7, 1.5, 0.9);
    decorado("log", 0.25, 2.9, 1.6, 0.7);
    const plantas = ["grass", "grass_large", "flower_purpleA", "flower_yellowA", "grass", "flower_redA", "mushroom_redGroup"];
    for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.2, r = 2.8 + (i * 37 % 10) / 10 * 1.4;
        const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.75;
        if (Math.abs(x) < 2.6 && z > -0.8 && z < 1) continue;   // no tapar el podio
        decorado(plantas[i % plantas.length], 0.3, x, z, a * 3);
    }
    // Luciérnagas que flotan alrededor
    const luciernagasPodio = [];
    for (let i = 0; i < 14; i++) {
        const l = spriteBrillo(0xfff09a, 0.32);
        l.userData = { x: (Math.random() - 0.5) * 7.5, y: 0.6 + Math.random() * 2.2, z: -2.5 + Math.random() * 3.5, f: Math.random() * 6.28 };
        e.add(l);
        luciernagasPodio.push(l);
    }

    const mezcladores = [];
    let ganador = null;
    const orden = [primeros[1], primeros[0], primeros[2]];
    orden.forEach(function(j, i) {
        if (!j) return;
        const puesto = j.puestoPodio || 3;
        const alto = ALTURA_PUESTO[puesto] || 0.42;
        // Bloque de piedra con musgo encima y la medalla en la cara de delante
        const bloque = new THREE.Mesh(new THREE.BoxGeometry(1.45, alto, 1.2),
            new THREE.MeshStandardMaterial({ color: 0x8b8781, roughness: 0.95, flatShading: true }));
        bloque.position.set(X_COLUMNA[i], alto / 2, 0);
        bloque.castShadow = true;
        bloque.receiveShadow = true;
        e.add(bloque);
        const musgo = new THREE.Mesh(new THREE.BoxGeometry(1.53, 0.08, 1.28),
            new THREE.MeshStandardMaterial({ color: 0x4f7f3c, roughness: 1, flatShading: true }));
        musgo.position.set(X_COLUMNA[i], alto + 0.02, 0);
        musgo.receiveShadow = true;
        e.add(musgo);
        const medalla = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24),
            new THREE.MeshStandardMaterial({ color: COLOR_PUESTO[puesto], emissive: COLOR_PUESTO[puesto], emissiveIntensity: 0.35, metalness: 0.6, roughness: 0.3 }));
        medalla.position.set(X_COLUMNA[i], Math.max(0.2, alto / 2), 0.605);
        e.add(medalla);
        // Anillo del color del jugador a sus pies, como en la partida
        const anilloPj = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.42, 28),
            new THREE.MeshBasicMaterial({ color: colorCss(j.color), transparent: true, opacity: 0.85 }));
        anilloPj.rotation.x = -Math.PI / 2;
        anilloPj.position.set(X_COLUMNA[i], alto + 0.07, 0.05);
        e.add(anilloPj);

        const nombreModelo = PERSONAJES[((j.color || 1) - 1) % PERSONAJES.length];
        const gltf = MODELOS[nombreModelo];
        const pj = SkeletonUtils.clone(gltf.scene);
        const caja = new THREE.Box3().setFromObject(gltf.scene);
        pj.scale.setScalar((puesto === 1 ? 1.35 : 1.15) / Math.max(0.01, caja.max.y - caja.min.y));
        pj.position.set(X_COLUMNA[i], alto, 0.05);
        pj.traverse(function(o) { if (o.isMesh) o.castShadow = true; });
        e.add(pj);

        const mixer = new THREE.AnimationMixer(pj);
        const celebra = puesto === 1 && j.puntos > 0;
        const clip = THREE.AnimationClip.findByName(gltf.animations, celebra ? "emote-yes" : "idle")
            || THREE.AnimationClip.findByName(gltf.animations, "idle");
        if (clip) {
            const accion = mixer.clipAction(clip);
            accion.time = Math.random();       // que no se muevan todos a la vez
            accion.play();
        }
        mezcladores.push(mixer);
        if (celebra) ganador = { x: X_COLUMNA[i], y: alto };
    });

    // Corona y chispas doradas sobre el ganador
    let corona = null, brillos = null;
    if (ganador) {
        corona = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.16, 5, 1, true),
            new THREE.MeshStandardMaterial({ color: 0xf2c14e, emissive: 0x9a6a10, emissiveIntensity: 1, metalness: 0.7, roughness: 0.25, side: THREE.DoubleSide }));
        corona.position.set(ganador.x, ganador.y + 1.65, 0.05);
        e.add(corona);
        const N = 40, pos = new Float32Array(N * 3);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        brillos = new THREE.Points(geo, new THREE.PointsMaterial({
            map: TEXTURA_BRILLO || texturaBrillo(), color: 0xffe58a, size: 0.18, transparent: true,
            blending: THREE.AdditiveBlending, depthWrite: false
        }));
        brillos.userData.semillas = Array.from({ length: N }, function() {
            return { a: Math.random() * 6.28, r: 0.5 + Math.random() * 0.6, v: 0.3 + Math.random() * 0.5, f: Math.random() };
        });
        e.add(brillos);
    }

    let anterior = performance.now();
    function vuelta(ahora) {
        if (!podio3d) return;
        const seg = Math.min(0.1, (ahora - anterior) / 1000);
        anterior = ahora;
        const ancho = lienzoPodio.clientWidth, alto = lienzoPodio.clientHeight;
        if (ancho && alto) {
            const tam = r.getSize(new THREE.Vector2());
            if (tam.x !== ancho || tam.y !== alto) {
                r.setSize(ancho, alto, false);
                cam.aspect = ancho / alto;
                // Si el panel es estrecho, la cámara se aleja para que quepan los tres
                cam.position.z = Math.max(7.6, 19 / cam.aspect);
                cam.updateProjectionMatrix();
            }
        }
        mezcladores.forEach(function(m) { m.update(seg); });
        luciernagasPodio.forEach(function(l) {
            const q = l.userData, t = ahora / 1000;
            l.position.set(q.x + Math.sin(t * 0.6 + q.f) * 0.4, q.y + Math.sin(t * 1.1 + q.f) * 0.2, q.z + Math.cos(t * 0.5 + q.f) * 0.3);
            l.material.opacity = 0.5 + Math.sin(t * 2 + q.f) * 0.4;
        });
        if (corona) {
            corona.rotation.y += seg * 1.5;
            corona.position.y = ganador.y + 1.65 + Math.sin(ahora / 400) * 0.05;
        }
        if (brillos) {
            const p = brillos.geometry.attributes.position;
            brillos.userData.semillas.forEach(function(q, i) {
                const subida = ((ahora / 1000) * q.v + q.f) % 1;
                p.setXYZ(i, ganador.x + Math.cos(q.a + subida * 3) * q.r, ganador.y + subida * 2, 0.05 + Math.sin(q.a + subida * 3) * q.r * 0.6);
            });
            p.needsUpdate = true;
        }
        r.render(e, cam);
        podio3d.vuelta = requestAnimationFrame(vuelta);
    }
    podio3d = { renderer: r, lienzo: lienzoPodio, vuelta: requestAnimationFrame(vuelta) };
    return true;
}

// Al cerrarse el panel final (jugar de nuevo, volver al inicio) se libera el podio
const panelFinal = document.getElementById("finPartida");
if (panelFinal) {
    new MutationObserver(function() { if (panelFinal.hidden) cerrarPodio(); })
        .observe(panelFinal, { attributes: true, attributeFilter: ["hidden"] });
}

window.Mundo3D = { calidad: aplicarCalidad, dibujar: dibujar, podio: mostrarPodio };
