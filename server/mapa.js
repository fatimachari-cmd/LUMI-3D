// ==========================================
// MAPA DEL BOSQUE (recursos LPC)
// ==========================================
// El mapa es el mismo para todos los jugadores de una partida.
// Todos los datos están en mapa-lpc.json. El servidor lo usa para las
// salidas (y en la fase 2 para las colisiones) y lo envía tal cual a los
// navegadores para que lo dibujen: así los dos usan exactamente los mismos datos.
//
// Medidas en píxeles del mundo: 2048 x 1280 (64 x 40 casillas de 32 px).
// - suelo.camino / suelo.agua: rejillas de 16 px ("1" = hay camino / agua).
// - paso: rejilla de 16 px por donde se puede andar ("1" = libre).
// - solidos: rectángulos [x, y, ancho, alto] que bloquean (troncos, rocas...).
// - objetos: [sprite, x, y, escala], ya ordenados por su base (y).
// - telaranas y niebla: zonas con efecto (se aplicarán en la fase 2).
// - puntosLuz: sitios pensados para las luces (se usarán en la fase 3).
// - salidas: dónde empieza cada jugador.
//
// Los gráficos y sus créditos están en public/assets/img/lpc/.

const MAPA = require("./mapa-lpc.json");

module.exports = MAPA;
