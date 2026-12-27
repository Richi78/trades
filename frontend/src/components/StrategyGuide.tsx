import { Link, NavLink, useParams } from 'react-router';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ShieldCheck,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type { BotConfig, StrategyType, Timeframe } from '../types';

interface StrategyDoc {
  id: StrategyType;
  shortName: string;
  title: string;
  tier: 'PRO' | 'CLÁSICA';
  regime: string;
  timeframe: Timeframe;
  winRate: string;
  riskReward: string;
  leverageRec: string;
  summary: string;
  recommendedPatch: Partial<BotConfig>;
  rules: {
    buy: string[];
    sell: string[];
    risk: string[];
  };
  example: {
    pair: string;
    capital: string;
    leverage: string;
    entry: string;
    exit: string;
    fees: string;
    netPnl: string;
    netRoe: string;
    walkthrough: string;
  };
  useWhen: string[];
  avoidWhen: string[];
}

const STRATEGIES: StrategyDoc[] = [
  {
    id: 'supertrend_vwap',
    shortName: 'Supertrend + VWAP',
    title: 'Supertrend + VWAP + Filtro ADX',
    tier: 'PRO',
    regime: 'Tendencia',
    timeframe: '5m',
    winRate: '42% – 50%',
    riskReward: '1 : 2.5',
    leverageRec: '2x – 5x',
    summary:
      'La combinación más sólida para sesiones intradía de 1 a 4 horas. Exige dirección institucional (precio respecto al VWAP), fuerza de tendencia real (ADX ≥ 22) y giro del Supertrend basado en ATR para entrar y seguir la tendencia.',
    recommendedPatch: {
      strategy: 'supertrend_vwap',
      timeframe: '5m',
      supertrend_period: 10,
      supertrend_mult: 3.0,
      adx_threshold: 22,
      stop_loss_pct: 1.4,
      take_profit_pct: 3.2,
      trailing_stop_pct: 1.2,
    },
    rules: {
      buy: [
        'Supertrend (10, 3.0) en verde (dirección alcista).',
        'Precio de cierre estrictamente por encima del VWAP.',
        'ADX(14) ≥ 22 confirmando tendencia activa (evita rangos).',
      ],
      sell: [
        'El Supertrend gira de verde a rojo (cierre inmediato de LONG).',
        'Con SHORT habilitado: Supertrend rojo + cierre bajo VWAP + ADX ≥ 22.',
      ],
      risk: [
        'Stop Loss inicial en 1.4% y Trailing Stop en 1.2% para acompañar la ola.',
        'Si ADX cae debajo de 22, el bot NO abre nuevas posiciones.',
      ],
    },
    example: {
      pair: 'BTC/USDT (5m)',
      capital: '$1,000 USDT margen',
      leverage: '3x ($3,000 exposición)',
      entry: '$88,200 (Supertrend verde, ADX 27, sobre VWAP $87,950)',
      exit: '$89,964 (+2.0% movimiento) por Trailing Stop',
      fees: '-$6.06 USDT (0.1% entrada + 0.1% salida sobre nominal)',
      netPnl: '+$53.94 USDT',
      netRoe: '+5.39% ROE',
      walkthrough:
        'Al exigir ADX ≥ 22 y VWAP a favor, ignora dos amagues laterales de la mañana y entra recién cuando el volumen institucional empuja el precio.',
    },
    useWhen: [
      'Hay noticias o sesiones con volumen real (apertura Europa / EE.UU.).',
      'BTC, ETH o SOL están rompiendo niveles y formando máximos crecientes.',
      'Buscás menos trades pero de mayor calidad y recorrido.',
    ],
    avoidWhen: [
      'Mercado completamente plano de madrugada (ADX < 18).',
      'Timeframe 1m con apalancamiento alto (las comisiones pesan más).',
    ],
  },
  {
    id: 'squeeze_breakout',
    shortName: 'Squeeze Breakout',
    title: 'Volatility Squeeze Breakout (BB + Volumen)',
    tier: 'PRO',
    regime: 'Ruptura',
    timeframe: '5m',
    winRate: '38% – 46%',
    riskReward: '1 : 3.0',
    leverageRec: '2x – 5x',
    summary:
      'Espera a que las Bandas de Bollinger se compriman (baja volatilidad = acumulación de energía) y dispara únicamente cuando una vela rompe la banda acompañada de un pico de volumen ≥ 1.5x del promedio.',
    recommendedPatch: {
      strategy: 'squeeze_breakout',
      timeframe: '5m',
      bb_period: 20,
      bb_std: 2.0,
      volume_mult: 1.5,
      stop_loss_pct: 1.2,
      take_profit_pct: 3.6,
      trailing_stop_pct: 1.0,
    },
    rules: {
      buy: [
        'Bandas de Bollinger comprimidas respecto a su ancho medio reciente (squeeze).',
        'Cierre de vela por encima de la banda superior.',
        'Volumen de esa vela ≥ 1.5x el promedio de las últimas 20 velas.',
      ],
      sell: [
        'Pérdida de la media central de Bollinger (SMA 20).',
        'Con SHORT habilitado: ruptura bajista post-squeeze con volumen ≥ 1.5x.',
      ],
      risk: [
        'Stop Loss corto (1.2%): si una ruptura vuelve rápido adentro del rango, era falsa.',
        'Trailing Stop (1.0%) para capturar expansiones verticales de 3%–5%.',
      ],
    },
    example: {
      pair: 'SOL/USDT (5m)',
      capital: '$1,000 USDT margen',
      leverage: '4x ($4,000 exposición)',
      entry: '$174.50 (ruptura sobre BB sup. $174.10 con volumen 2.1x)',
      exit: '$179.74 (+3.0% expansión) por Take Profit',
      fees: '-$8.12 USDT',
      netPnl: '+$111.88 USDT',
      netRoe: '+11.19% ROE',
      walkthrough:
        'Durante 45 minutos el precio se movió apenas 0.4%. El bot se mantuvo quieto ahorrando comisiones y entró en la primera vela verde con volumen doble.',
    },
    useWhen: [
      'Después de consolidaciones largas antes de un movimiento fuerte.',
      'Altcoins líquidas (SOL, AVAX, ETH, XRP) con picos de volumen claros.',
    ],
    avoidWhen: [
      'Rupturas sin volumen (suelen devolverse rápido al rango).',
      'Después de que ya hubo una vela gigante (el canal ya está expandido).',
    ],
  },
  {
    id: 'trend_pullback',
    shortName: 'Trend Pullback',
    title: 'Pullback en Tendencia (EMA50 + EMA21 + RSI)',
    tier: 'PRO',
    regime: 'Tendencia',
    timeframe: '15m',
    winRate: '48% – 55%',
    riskReward: '1 : 2.2',
    leverageRec: '2x – 4x',
    summary:
      'En lugar de comprar caro en la cima de un cruce de medias, usa la EMA 50 como filtro de tendencia macro y espera un retroceso sano hacia la EMA 21 con RSI enfriándose y volviendo a girar a favor.',
    recommendedPatch: {
      strategy: 'trend_pullback',
      timeframe: '15m',
      ema_slow: 21,
      rsi_period: 14,
      stop_loss_pct: 1.2,
      take_profit_pct: 2.8,
      trailing_stop_pct: 1.0,
    },
    rules: {
      buy: [
        'Cierre > EMA 50 y EMA 21 > EMA 50 (tendencia alcista confirmada).',
        'La vela previa tocó la EMA 21 o enfrió el RSI hasta ≤ 46.',
        'La vela actual recupera por encima de EMA 21 con RSI girando al alza.',
      ],
      sell: [
        'Alineación bajista (bajo EMA 50) con rebote a EMA 21 y RSI ≥ 54 girando abajo.',
        'Cierre por Stop Loss o Take Profit con mejor relación riesgo/beneficio.',
      ],
      risk: [
        'Permite Stops mucho más ajustados que perseguir rupturas.',
        'Excelente combinación con Trailing Stop de 1.0%.',
      ],
    },
    example: {
      pair: 'ETH/USDT (15m)',
      capital: '$1,000 USDT margen',
      leverage: '3x ($3,000 exposición)',
      entry: '$2,940 (sobre EMA50 $2,905, rebote exacto en EMA21 y RSI 43 → 48)',
      exit: '$3,013 (+2.5%) por Take Profit',
      fees: '-$6.08 USDT',
      netPnl: '+$68.92 USDT',
      netRoe: '+6.89% ROE',
      walkthrough:
        'Evita entrar cuando ETH ya había subido +3% en línea recta; compra el descanso con riesgo acotado por debajo de la EMA 21.',
    },
    useWhen: [
      'Tendencias ordenadas que suben en "escalera" con retrocesos suaves.',
      'Sesiones de 2 a 4 horas en gráficos de 5m o 15m.',
    ],
    avoidWhen: [
      'Cambios bruscos en "V" donde el precio cruza la EMA 50 repetidamente.',
      'Mercados muy erráticos con mechas largas en ambas direcciones.',
    ],
  },
  {
    id: 'ema_cross',
    shortName: 'EMA Cross',
    title: 'Cruce de Medias (EMA 9 / EMA 21)',
    tier: 'CLÁSICA',
    regime: 'Tendencia',
    timeframe: '15m',
    winRate: '35% – 44%',
    riskReward: '1 : 2.0',
    leverageRec: '1x – 3x',
    summary:
      'Estrategia clásica de seguimiento de tendencia. Sencilla y transparente: compra cuando la media rápida (EMA 9) cruza arriba de la lenta (EMA 21) y vende en el cruce opuesto.',
    recommendedPatch: {
      strategy: 'ema_cross',
      timeframe: '15m',
      ema_fast: 9,
      ema_slow: 21,
      stop_loss_pct: 1.5,
      take_profit_pct: 3.0,
      trailing_stop_pct: 0,
    },
    rules: {
      buy: [
        'Vela previa: EMA 9 ≤ EMA 21.',
        'Vela cerrada actual: EMA 9 > EMA 21 (Golden Cross intradía).',
      ],
      sell: [
        'EMA 9 cruza por debajo de EMA 21 (Death Cross intradía).',
      ],
      risk: [
        'Usar Stop Loss obligatorio para cortar rápido los cruces falsos.',
        'Ideal compararla en Backtest contra Supertrend + VWAP para ver cuánto filtra el ADX.',
      ],
    },
    example: {
      pair: 'BTC/USDT (15m)',
      capital: '$1,000 USDT margen',
      leverage: '2x ($2,000 exposición)',
      entry: '$88,500 (cruce EMA9 > EMA21)',
      exit: '$89,827 (+1.5%) por cruce inverso / SL',
      fees: '-$4.03 USDT',
      netPnl: '+$25.97 USDT',
      netRoe: '+2.60% ROE',
      walkthrough:
        'Captura tendencias limpias, pero en la zona sombreada del gráfico lateral produce dos entradas pequeñas con pérdida que restan parte de la ganancia.',
    },
    useWhen: [
      'Para aprender cómo responde el bot a señales de tendencia.',
      'Tendencias muy largas en 15m o 1h.',
    ],
    avoidWhen: [
      'Mercados laterales (genera efecto "serrucho" o whipsaw).',
      'Timeframe 1m por exceso de operaciones y comisiones.',
    ],
  },
  {
    id: 'rsi_reversion',
    shortName: 'RSI Reversión',
    title: 'Reversión RSI (Sobreventa / Sobrecompra)',
    tier: 'CLÁSICA',
    regime: 'Lateral',
    timeframe: '5m',
    winRate: '52% – 62%',
    riskReward: '1 : 1.5',
    leverageRec: '1x – 2x',
    summary:
      'Pensada para mercados en rango. No compra ciegamente apenas el RSI cae bajo 30: espera a que el oscilador salga de sobreventa (cruce hacia arriba de 30) para confirmar que la presión vendedora aflojó.',
    recommendedPatch: {
      strategy: 'rsi_reversion',
      timeframe: '5m',
      rsi_period: 14,
      rsi_oversold: 30,
      rsi_overbought: 70,
      stop_loss_pct: 1.3,
      take_profit_pct: 2.0,
      trailing_stop_pct: 0,
    },
    rules: {
      buy: [
        'Vela previa con RSI(14) ≤ 30 (sobreventa).',
        'Vela actual cierra con RSI(14) > 30 (confirmación de rebote).',
      ],
      sell: [
        'RSI(14) alcanza ≥ 70 (zona de sobrecompra).',
      ],
      risk: [
        'No promediar pérdidas si el precio sigue cayendo con tendencia fuerte.',
        'Mantener apalancamiento bajo (1x–2x) en estrategias contra-tendencia.',
      ],
    },
    example: {
      pair: 'ADA/USDT (5m)',
      capital: '$1,000 USDT margen',
      leverage: '2x ($2,000 exposición)',
      entry: '$0.7650 (RSI saliendo de 27 → 32)',
      exit: '$0.7803 (+2.0% cuando RSI tocó 71)',
      fees: '-$4.04 USDT',
      netPnl: '+$35.96 USDT',
      netRoe: '+3.60% ROE',
      walkthrough:
        'Durante un rango de 2 horas entre $0.76 y $0.79, el bot compra cerca del piso y toma ganancias en el techo del canal.',
    },
    useWhen: [
      'Días tranquilos con ADX bajo (< 20) y soportes/resistencias claros.',
      'Sesiones nocturnas o de fin de semana sin tendencia macro.',
    ],
    avoidWhen: [
      'Desplomes fuertes o noticias bajistas (el RSI puede quedar en < 30 horas).',
    ],
  },
  {
    id: 'bb_breakout',
    shortName: 'Bollinger Rebote',
    title: 'Bandas de Bollinger (Rebote en Canal)',
    tier: 'CLÁSICA',
    regime: 'Lateral',
    timeframe: '5m',
    winRate: '50% – 58%',
    riskReward: '1 : 1.6',
    leverageRec: '1x – 2x',
    summary:
      'Aprovecha la regresión a la media dentro de un canal de ±2 desviaciones estándar. Compra cuando el precio perfora la banda inferior y logra cerrar nuevamente dentro del canal.',
    recommendedPatch: {
      strategy: 'bb_breakout',
      timeframe: '5m',
      bb_period: 20,
      bb_std: 2.0,
      stop_loss_pct: 1.4,
      take_profit_pct: 2.2,
      trailing_stop_pct: 0,
    },
    rules: {
      buy: [
        'Vela previa cerró en o por debajo de la banda inferior (SMA20 - 2σ).',
        'Vela actual recupera y cierra por encima de la banda inferior.',
      ],
      sell: [
        'Precio toca o supera la banda superior (SMA20 + 2σ).',
      ],
      risk: [
        'Si el mercado entra en tendencia bajista violenta ("walking the band"), confiar en el Stop Loss.',
      ],
    },
    example: {
      pair: 'XRP/USDT (5m)',
      capital: '$1,000 USDT margen',
      leverage: '2x ($2,000 exposición)',
      entry: '$2.3120 (rechazo y cierre sobre banda inf. $2.3080)',
      exit: '$2.3629 (+2.2% en banda superior)',
      fees: '-$4.04 USDT',
      netPnl: '+$39.96 USDT',
      netRoe: '+4.00% ROE',
      walkthrough:
        'La vela de pánico dejó mecha fuera de la banda inferior pero cerró adentro: señal típica de agotamiento vendedor dentro de un rango.',
    },
    useWhen: [
      'Volatilidad oscilante con reversiones frecuentes hacia la SMA 20.',
      'Complemento ideal para comparar contra Squeeze Breakout en días laterales.',
    ],
    avoidWhen: [
      'Rupturas con alto volumen (ahí conviene usar Squeeze Breakout).',
    ],
  },
];

function StrategyDiagram({ id }: { id: StrategyType }) {
  const renderChartContent = () => {
    switch (id) {
      case 'supertrend_vwap':
        return (
          <>
            {/* Price & VWAP & Supertrend */}
            <path d="M 35 162 Q 160 156, 265 138 T 490 92 T 685 58" fill="none" stroke="#facc15" strokeWidth="2.2" strokeDasharray="6 4" />
            <text x="615" y="48" fill="#facc15" fontSize="11" fontWeight="700">VWAP</text>

            {/* Supertrend red -> green */}
            <polyline points="35,126 110,126 155,134 215,134" fill="none" stroke="#f43f5e" strokeWidth="2.8" />
            <polyline points="235,168 310,152 385,136 460,116 540,94 620,82 685,72" fill="none" stroke="#10b981" strokeWidth="2.8" />
            <text x="90" y="117" fill="#fb7185" fontSize="10" fontWeight="700">Supertrend Bajista</text>
            <text x="415" y="149" fill="#34d399" fontSize="10" fontWeight="700">Supertrend (Trailing)</text>

            {/* Candles */}
            {[
              [55, 148, 158, 142, 165, false],
              [95, 152, 162, 146, 168, false],
              [135, 156, 164, 150, 171, false],
              [175, 160, 150, 146, 166, true],
              [215, 152, 134, 130, 156, true],
              [255, 136, 118, 114, 140, true],
              [295, 122, 128, 117, 133, false],
              [335, 126, 108, 104, 130, true],
              [375, 110, 96, 92, 114, true],
              [415, 98, 103, 93, 108, false],
              [455, 100, 82, 78, 104, true],
              [495, 84, 70, 66, 88, true],
              [535, 72, 60, 56, 76, true],
              [575, 62, 54, 48, 66, true],
              [615, 56, 68, 52, 74, false],
              [655, 68, 86, 64, 92, false],
            ].map(([x, o, c, h, l, bull], i) => {
              const color = bull ? '#10b981' : '#f43f5e';
              const top = Math.min(Number(o), Number(c));
              const bodyH = Math.max(Math.abs(Number(c) - Number(o)), 4);
              return (
                <g key={i}>
                  <line x1={Number(x)} y1={Number(h)} x2={Number(x)} y2={Number(l)} stroke={color} strokeWidth="1.6" />
                  <rect x={Number(x) - 6} y={top} width="12" height={bodyH} rx="1.5" fill={color} />
                </g>
              );
            })}

            {/* Entry / Exit callouts */}
            <circle cx="255" cy="118" r="5" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
            <rect x="200" y="78" width="112" height="24" rx="5" fill="rgba(16,185,129,0.2)" stroke="#10b981" />
            <text x="256" y="94" fill="#34d399" fontSize="10" fontWeight="700" textAnchor="middle">ENTRADA LONG</text>

            <circle cx="655" cy="86" r="5" fill="#f43f5e" stroke="#fff" strokeWidth="1.5" />
            <rect x="595" y="102" width="102" height="22" rx="5" fill="rgba(244,63,94,0.2)" stroke="#f43f5e" />
            <text x="646" y="117" fill="#fb7185" fontSize="10" fontWeight="700" textAnchor="middle">SALIDA / GIRO</text>

            {/* ADX subpanel */}
            <line x1="25" y1="200" x2="695" y2="200" stroke="#1f2a3e" strokeWidth="1" />
            <text x="34" y="216" fill="#9aa7bd" fontSize="10" fontWeight="600">ADX (14)</text>
            <line x1="25" y1="242" x2="695" y2="242" stroke="#f59e0b" strokeDasharray="4 4" strokeWidth="1.2" />
            <text x="650" y="238" fill="#fbbf24" fontSize="9.5">Umbral 22</text>
            <path d="M 35 262 L 130 258 L 210 248 L 255 234 L 350 220 L 470 214 L 580 218 L 685 236" fill="none" stroke="#22d3ee" strokeWidth="2.2" />
            <rect x="35" y="242" width="185" height="28" fill="rgba(148,163,184,0.08)" />
            <text x="128" y="261" fill="#69778f" fontSize="9.5" textAnchor="middle">Sin trade (lateral)</text>
          </>
        );

      case 'squeeze_breakout':
        return (
          <>
            {/* Squeeze highlight */}
            <rect x="115" y="96" width="235" height="68" rx="6" fill="rgba(167,139,250,0.10)" stroke="rgba(167,139,250,0.35)" strokeDasharray="4 3" />
            <text x="232" y="90" fill="#c4b5fd" fontSize="10" fontWeight="700" textAnchor="middle">COMPRESIÓN (SQUEEZE)</text>

            {/* BB Upper & Lower */}
            <path d="M 35 76 C 110 88, 130 108, 220 110 C 310 112, 340 108, 375 84 C 440 46, 540 34, 685 32" fill="none" stroke="#a78bfa" strokeWidth="2" />
            <path d="M 35 178 C 110 166, 130 148, 220 146 C 310 144, 340 148, 375 154 C 440 162, 540 156, 685 150" fill="none" stroke="#a78bfa" strokeWidth="2" />

            {/* Candles */}
            {[
              [60, 126, 136, 118, 146, false],
              [100, 134, 124, 116, 142, true],
              [140, 126, 132, 120, 138, false],
              [180, 132, 124, 120, 136, true],
              [220, 126, 130, 121, 136, false],
              [260, 130, 124, 120, 134, true],
              [300, 125, 130, 122, 135, false],
              [340, 129, 121, 118, 134, true],
              [380, 122, 86, 82, 124, true],
              [420, 86, 68, 62, 92, true],
              [460, 70, 78, 66, 84, false],
              [500, 76, 56, 52, 80, true],
              [540, 58, 46, 42, 62, true],
              [580, 48, 54, 44, 60, false],
              [620, 52, 42, 38, 56, true],
            ].map(([x, o, c, h, l, bull], i) => {
              const color = bull ? '#10b981' : '#f43f5e';
              const top = Math.min(Number(o), Number(c));
              const bodyH = Math.max(Math.abs(Number(c) - Number(o)), 4);
              return (
                <g key={i}>
                  <line x1={Number(x)} y1={Number(h)} x2={Number(x)} y2={Number(l)} stroke={color} strokeWidth="1.6" />
                  <rect x={Number(x) - 6} y={top} width="12" height={bodyH} rx="1.5" fill={color} />
                </g>
              );
            })}

            <circle cx="380" cy="86" r="5" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
            <rect x="330" y="42" width="118" height="24" rx="5" fill="rgba(16,185,129,0.2)" stroke="#10b981" />
            <text x="389" y="58" fill="#34d399" fontSize="10" fontWeight="700" textAnchor="middle">RUPTURA + VOL</text>

            {/* Volume subpanel */}
            <line x1="25" y1="196" x2="695" y2="196" stroke="#1f2a3e" strokeWidth="1" />
            <text x="34" y="212" fill="#9aa7bd" fontSize="10" fontWeight="600">VOLUMEN</text>
            <line x1="25" y1="238" x2="695" y2="238" stroke="#facc15" strokeDasharray="4 4" strokeWidth="1.1" />
            <text x="640" y="233" fill="#facc15" fontSize="9.5">1.5x media</text>
            {[
              [60, 14, false], [100, 12, true], [140, 10, false], [180, 11, true],
              [220, 9, false], [260, 10, true], [300, 8, false], [340, 13, true],
              [380, 48, true], [420, 36, true], [460, 20, false], [500, 30, true],
              [540, 24, true], [580, 15, false], [620, 18, true],
            ].map(([x, h, bull], i) => (
              <rect
                key={i}
                x={Number(x) - 6}
                y={266 - Number(h)}
                width="12"
                height={Number(h)}
                rx="1.5"
                fill={i === 8 ? '#22d3ee' : bull ? 'rgba(16,185,129,0.55)' : 'rgba(244,63,94,0.45)'}
              />
            ))}
          </>
        );

      case 'trend_pullback':
        return (
          <>
            {/* EMA 50 macro */}
            <path d="M 35 186 Q 240 162, 430 132 T 685 88" fill="none" stroke="#a78bfa" strokeWidth="2.5" />
            <text x="615" y="110" fill="#c4b5fd" fontSize="11" fontWeight="700">EMA 50</text>

            {/* EMA 21 pullback */}
            <path d="M 35 162 Q 190 128, 310 118 T 490 88 T 685 52" fill="none" stroke="#f59e0b" strokeWidth="2.2" />
            <text x="615" y="42" fill="#fbbf24" fontSize="11" fontWeight="700">EMA 21</text>

            {/* Candles showing pullback to EMA21 */}
            {[
              [60, 156, 140, 134, 160, true],
              [100, 140, 122, 118, 144, true],
              [140, 124, 102, 98, 128, true],
              [180, 102, 86, 82, 106, true],
              [220, 88, 98, 84, 104, false],
              [260, 98, 110, 94, 116, false],
              [300, 112, 120, 108, 128, false],
              [340, 120, 102, 98, 124, true],
              [380, 102, 84, 78, 106, true],
              [420, 84, 70, 66, 88, true],
              [460, 72, 80, 68, 88, false],
              [500, 82, 90, 78, 96, false],
              [540, 90, 70, 64, 92, true],
              [580, 70, 52, 48, 74, true],
              [620, 54, 40, 36, 58, true],
            ].map(([x, o, c, h, l, bull], i) => {
              const color = bull ? '#10b981' : '#f43f5e';
              const top = Math.min(Number(o), Number(c));
              const bodyH = Math.max(Math.abs(Number(c) - Number(o)), 4);
              return (
                <g key={i}>
                  <line x1={Number(x)} y1={Number(h)} x2={Number(x)} y2={Number(l)} stroke={color} strokeWidth="1.6" />
                  <rect x={Number(x) - 6} y={top} width="12" height={bodyH} rx="1.5" fill={color} />
                </g>
              );
            })}

            <circle cx="340" cy="102" r="5" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
            <rect x="275" y="138" width="132" height="24" rx="5" fill="rgba(16,185,129,0.2)" stroke="#10b981" />
            <text x="341" y="154" fill="#34d399" fontSize="10" fontWeight="700" textAnchor="middle">PULLBACK + GIRO</text>

            {/* RSI subpanel */}
            <line x1="25" y1="196" x2="695" y2="196" stroke="#1f2a3e" strokeWidth="1" />
            <text x="34" y="212" fill="#9aa7bd" fontSize="10" fontWeight="600">RSI (14)</text>
            <line x1="25" y1="244" x2="695" y2="244" stroke="#334155" strokeDasharray="4 4" strokeWidth="1.1" />
            <text x="645" y="256" fill="#9aa7bd" fontSize="9.5">Nivel 46</text>
            <path d="M 60 226 L 180 212 L 260 236 L 300 250 L 340 238 L 420 216 L 500 246 L 540 232 L 620 212" fill="none" stroke="#22d3ee" strokeWidth="2.2" />
            <circle cx="300" cy="250" r="4" fill="#fbbf24" />
            <circle cx="500" cy="246" r="4" fill="#fbbf24" />
          </>
        );

      case 'ema_cross':
        return (
          <>
            {/* Choppy warning zone */}
            <rect x="275" y="54" width="175" height="162" rx="6" fill="rgba(245,158,11,0.08)" stroke="rgba(245,158,11,0.3)" strokeDasharray="4 4" />
            <text x="362" y="46" fill="#fbbf24" fontSize="10" fontWeight="700" textAnchor="middle">ZONA LATERAL (cruces falsos)</text>

            <path d="M 35 190 Q 150 165, 250 112 T 360 128 T 470 112 T 685 168" fill="none" stroke="#f59e0b" strokeWidth="2.3" />
            <path d="M 35 206 Q 130 155, 195 92 T 315 142 T 390 108 T 475 130 T 580 180 L 685 194" fill="none" stroke="#22d3ee" strokeWidth="2.3" />

            <text x="612" y="156" fill="#fbbf24" fontSize="11" fontWeight="700">EMA 21</text>
            <text x="612" y="206" fill="#67e8f9" fontSize="11" fontWeight="700">EMA 9</text>

            <circle cx="152" cy="144" r="5.5" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
            <rect x="92" y="88" width="110" height="24" rx="5" fill="rgba(16,185,129,0.2)" stroke="#10b981" />
            <text x="147" y="104" fill="#34d399" fontSize="10" fontWeight="700" textAnchor="middle">CRUCE BUY</text>

            <circle cx="515" cy="142" r="5.5" fill="#f43f5e" stroke="#fff" strokeWidth="1.5" />
            <rect x="468" y="88" width="110" height="24" rx="5" fill="rgba(244,63,94,0.2)" stroke="#f43f5e" />
            <text x="523" y="104" fill="#fb7185" fontSize="10" fontWeight="700" textAnchor="middle">CRUCE SELL</text>
          </>
        );

      case 'rsi_reversion':
        return (
          <>
            {/* Price range channel */}
            <rect x="35" y="42" width="650" height="122" fill="rgba(148,163,184,0.04)" stroke="#1f2a3e" />
            <path d="M 35 90 L 125 144 L 220 76 L 315 152 L 420 68 L 520 142 L 620 64 L 685 110" fill="none" stroke="#cbd5e1" strokeWidth="2.4" />
            <circle cx="142" cy="136" r="5" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
            <text x="142" y="158" fill="#34d399" fontSize="10" fontWeight="700" textAnchor="middle">BUY</text>
            <circle cx="332" cy="142" r="5" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
            <text x="332" y="162" fill="#34d399" fontSize="10" fontWeight="700" textAnchor="middle">BUY</text>
            <circle cx="420" cy="68" r="5" fill="#f43f5e" stroke="#fff" strokeWidth="1.5" />
            <text x="420" y="57" fill="#fb7185" fontSize="10" fontWeight="700" textAnchor="middle">SELL</text>

            {/* RSI Subpanel */}
            <line x1="25" y1="184" x2="695" y2="184" stroke="#1f2a3e" strokeWidth="1" />
            <rect x="35" y="196" width="650" height="22" fill="rgba(244,63,94,0.12)" />
            <rect x="35" y="246" width="650" height="24" fill="rgba(16,185,129,0.12)" />
            <line x1="35" y1="218" x2="685" y2="218" stroke="#f43f5e" strokeDasharray="4 4" strokeWidth="1.1" />
            <line x1="35" y1="246" x2="685" y2="246" stroke="#10b981" strokeDasharray="4 4" strokeWidth="1.1" />
            <text x="646" y="213" fill="#fb7185" fontSize="9.5">RSI 70</text>
            <text x="646" y="261" fill="#34d399" fontSize="9.5">RSI 30</text>
            <path d="M 35 232 L 125 262 L 145 244 L 220 216 L 315 264 L 335 244 L 420 202 L 520 260 L 620 204 L 685 232" fill="none" stroke="#22d3ee" strokeWidth="2.2" />
          </>
        );

      case 'bb_breakout':
      default:
        return (
          <>
            <path d="M 35 62 L 685 62" fill="none" stroke="#a78bfa" strokeWidth="2" />
            <path d="M 35 128 L 685 128" fill="none" stroke="#64748b" strokeDasharray="5 5" strokeWidth="1.5" />
            <path d="M 35 196 L 685 196" fill="none" stroke="#a78bfa" strokeWidth="2" />
            <text x="605" y="53" fill="#c4b5fd" fontSize="10.5" fontWeight="700">Banda Sup (+2σ)</text>
            <text x="615" y="121" fill="#94a3b8" fontSize="10">SMA 20</text>
            <text x="605" y="212" fill="#c4b5fd" fontSize="10.5" fontWeight="700">Banda Inf (-2σ)</text>

            <path d="M 40 132 L 115 162 L 175 212 L 210 184 L 295 140 L 385 110 L 455 58 L 535 118 L 620 182 L 675 152" fill="none" stroke="#cbd5e1" strokeWidth="2.4" />
            <circle cx="210" cy="184" r="5.5" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
            <rect x="150" y="222" width="142" height="24" rx="5" fill="rgba(16,185,129,0.2)" stroke="#10b981" />
            <text x="221" y="238" fill="#34d399" fontSize="10" fontWeight="700" textAnchor="middle">CIERRE ADENTRO (BUY)</text>

            <circle cx="455" cy="58" r="5.5" fill="#f43f5e" stroke="#fff" strokeWidth="1.5" />
            <rect x="392" y="22" width="128" height="24" rx="5" fill="rgba(244,63,94,0.2)" stroke="#f43f5e" />
            <text x="456" y="38" fill="#fb7185" fontSize="10" fontWeight="700" textAnchor="middle">TOQUE BANDA SUP</text>
          </>
        );
    }
  };

  return (
    <div className="guide-svg-box">
      <svg viewBox="0 0 720 278" width="100%" height="278" role="img" aria-label={`Diagrama ilustrativo de la estrategia ${id}`}>
        <defs>
          <pattern id={`grid-${id}`} width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#151f30" strokeWidth="1" />
          </pattern>
        </defs>
        <rect x="0" y="0" width="720" height="278" rx="8" fill="#090e18" />
        <rect x="0" y="0" width="720" height="278" rx="8" fill={`url(#grid-${id})`} />
        {renderChartContent()}
      </svg>
    </div>
  );
}

interface StrategyGuideProps {
  activeStrategy: StrategyType;
  busy: boolean;
  onSelectStrategy: (patch: Partial<BotConfig>) => Promise<void>;
}

export function StrategyGuide({ activeStrategy, busy, onSelectStrategy }: StrategyGuideProps) {
  const { strategyId } = useParams<{ strategyId?: string }>();
  const currentDoc = STRATEGIES.find((s) => s.id === strategyId);
  const showOverview = !currentDoc;

  return (
    <section className="panel guide-container" aria-label="Guía visual de estrategias">
      <nav className="guide-tabs" aria-label="Estrategias disponibles">
        <NavLink
          to="/estrategias"
          end
          className={({ isActive }) => `guide-tab ${isActive || showOverview ? 'active' : ''}`}
        >
          <BookOpen size={15} />
          Resumen Comparativo
        </NavLink>
        {STRATEGIES.map((s) => (
          <NavLink
            key={s.id}
            to={`/estrategias/${s.id}`}
            className={({ isActive }) => `guide-tab ${isActive ? 'active' : ''}`}
          >
            <span className={`guide-tier-dot ${s.tier === 'PRO' ? 'pro' : ''}`} />
            {s.shortName}
          </NavLink>
        ))}
      </nav>

      {showOverview && (
        <div className="guide-body">
          <div className="guide-hero">
            <div>
              <h1 style={{ margin: '0 0 6px', fontSize: '1.25rem' }}>
                Manual de Estrategias para Sesiones de 1 a 4 Horas
              </h1>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                Elegí una estrategia acorde al estado actual del mercado. Cada pestaña incluye su gráfico ilustrativo, reglas exactas de entrada/salida y un ejemplo numérico con comisiones reales.
              </p>
            </div>
          </div>

          <div tabIndex={0} role="region" aria-label="Tabla comparativa de estrategias" className="table-wrapper">
            <table className="data-table">
              <caption>Comparativa de estrategias disponibles</caption>
              <thead>
                <tr>
                  <th scope="col">Estrategia</th>
                  <th scope="col">Nivel</th>
                  <th scope="col">Régimen ideal</th>
                  <th scope="col">Timeframe</th>
                  <th scope="col">Win Rate est.</th>
                  <th scope="col">Ratio R:R</th>
                  <th scope="col">Apalancamiento</th>
                  <th scope="col">Ver</th>
                </tr>
              </thead>
              <tbody>
                {STRATEGIES.map((s) => (
                  <tr key={s.id}>
                    <th scope="row">
                      {s.title}
                      {activeStrategy === s.id && (
                        <span className="badge badge-accent" style={{ marginLeft: 8, padding: '1px 7px', fontSize: '0.68rem' }}>
                          Activa
                        </span>
                      )}
                    </th>
                    <td data-label="Nivel">
                      <span className={`badge ${s.tier === 'PRO' ? 'badge-bull' : 'badge-neutral'}`}>{s.tier}</span>
                    </td>
                    <td data-label="Régimen">{s.regime}</td>
                    <td data-label="Timeframe" className="mono">{s.timeframe}</td>
                    <td data-label="Win Rate" className="mono">{s.winRate}</td>
                    <td data-label="R:R" className="mono">{s.riskReward}</td>
                    <td data-label="Apalancamiento" className="mono">{s.leverageRec}</td>
                    <td data-label="Ver">
                      <Link
                        to={`/estrategias/${s.id}`}
                        className="btn btn-sm btn-primary"
                      >
                        Detalle <ArrowRight size={13} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="guide-pillars">
            <div className="guide-pillar-card">
              <div className="guide-pillar-title text-warn">
                <Zap size={16} />
                Comisiones + Apalancamiento
              </div>
              <p>
                Entrar y salir con orden market cuesta ~<strong>0.2%</strong> sobre el nominal. A <strong>5x</strong>, arrancás <strong>-1.0% ROE</strong> abajo. Por eso conviene operar en <strong>5m o 15m</strong> en lugar de sobre-operar en 1m.
              </p>
            </div>
            <div className="guide-pillar-card">
              <div className="guide-pillar-title text-bull">
                <TrendingUp size={16} />
                Filtro de Régimen (ADX)
              </div>
              <p>
                Las estrategias de tendencia ganan en impulsos y pierden en laterales. Con <strong>ADX ≥ 22</strong>, el bot se mantiene quieto cuando no hay dirección clara y reduce pérdidas por ruido.
              </p>
            </div>
            <div className="guide-pillar-card">
              <div className="guide-pillar-title" style={{ color: '#67e8f9' }}>
                <ShieldCheck size={16} />
                Trailing Stop Dinámico
              </div>
              <p>
                Configuralo en el panel derecho (ej. <strong>1.0% – 1.2%</strong>). A medida que el precio avanza a tu favor, el bot sube el Stop Loss solo para asegurar ganancias y dejar correr las olas grandes.
              </p>
            </div>
          </div>
        </div>
      )}

      {currentDoc && (
        <div className="guide-body">
          <div className="guide-hero">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                <span className={`badge ${currentDoc.tier === 'PRO' ? 'badge-bull' : 'badge-neutral'}`}>{currentDoc.tier}</span>
                <span className="badge badge-accent">Régimen: {currentDoc.regime}</span>
                <span className="badge badge-neutral mono">TF ideal: {currentDoc.timeframe}</span>
                <span className="badge badge-neutral mono">WR {currentDoc.winRate}</span>
                <span className="badge badge-neutral mono">R:R {currentDoc.riskReward}</span>
                <span className="badge badge-warn mono">Lev {currentDoc.leverageRec}</span>
              </div>
              <h1 style={{ margin: '0 0 6px', fontSize: '1.25rem' }}>{currentDoc.title}</h1>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem', maxWidth: 820 }}>
                {currentDoc.summary}
              </p>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void onSelectStrategy(currentDoc.recommendedPatch)}
            >
              Usar esta estrategia en el Bot
              <ArrowRight size={15} />
            </button>
          </div>

          <StrategyDiagram id={currentDoc.id} />

          <div className="guide-rules-grid">
            <div className="guide-card">
              <h2 className="guide-card-title text-bull">Condición de Entrada (LONG)</h2>
              <ul className="guide-list">
                {currentDoc.rules.buy.map((item, i) => <li key={i}>{item}</li>)}
              </ul>
            </div>
            <div className="guide-card">
              <h2 className="guide-card-title text-bear">Salida / Entrada SHORT</h2>
              <ul className="guide-list">
                {currentDoc.rules.sell.map((item, i) => <li key={i}>{item}</li>)}
              </ul>
            </div>
            <div className="guide-card">
              <h2 className="guide-card-title" style={{ color: '#67e8f9' }}>Gestión de Riesgo</h2>
              <ul className="guide-list">
                {currentDoc.rules.risk.map((item, i) => <li key={i}>{item}</li>)}
              </ul>
            </div>
          </div>

          <div className="guide-example-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
              <h2 style={{ margin: 0, fontSize: '0.98rem' }}>
                Ejemplo numérico real — <span className="mono">{currentDoc.example.pair}</span>
              </h2>
              <span className="badge badge-bull mono" style={{ fontSize: '0.82rem' }}>
                {currentDoc.example.netPnl} ({currentDoc.example.netRoe})
              </span>
            </div>
            <div className="guide-example-grid mono">
              <div><span>Margen:</span> <strong>{currentDoc.example.capital}</strong></div>
              <div><span>Exposición:</span> <strong>{currentDoc.example.leverage}</strong></div>
              <div><span>Entrada:</span> <strong>{currentDoc.example.entry}</strong></div>
              <div><span>Salida:</span> <strong>{currentDoc.example.exit}</strong></div>
              <div><span>Comisiones:</span> <strong className="text-bear">{currentDoc.example.fees}</strong></div>
            </div>
            <p style={{ margin: '10px 0 0', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              {currentDoc.example.walkthrough}
            </p>
          </div>

          <div className="guide-pros-cons">
            <div className="guide-card">
              <h2 className="guide-card-title text-bull">
                <CheckCircle2 size={15} /> Cuándo conviene usarla
              </h2>
              <ul className="guide-list">
                {currentDoc.useWhen.map((item, i) => <li key={i}>{item}</li>)}
              </ul>
            </div>
            <div className="guide-card">
              <h2 className="guide-card-title text-warn">
                <AlertTriangle size={15} /> Cuándo evitarla
              </h2>
              <ul className="guide-list">
                {currentDoc.avoidWhen.map((item, i) => <li key={i}>{item}</li>)}
              </ul>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
