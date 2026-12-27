from dataclasses import dataclass

from .models import BotConfig, Trade

MAINTENANCE_MARGIN_RATE = 0.005  # 0.5% isolated maintenance margin buffer


@dataclass
class RiskCheckResult:
    allowed: bool
    reason: str
    order_amount_usdt: float = 0.0


def is_short_side(side: str) -> bool:
    return side.upper() == "SHORT"


def calc_liquidation_price(entry_price: float, leverage: int, side: str) -> float | None:
    if leverage <= 1:
        return None
    if is_short_side(side):
        liq = entry_price * (1.0 + (1.0 / leverage) - MAINTENANCE_MARGIN_RATE)
    else:
        liq = max(0.0, entry_price * (1.0 - (1.0 / leverage) + MAINTENANCE_MARGIN_RATE))
    return round(liq, 6)


class RiskManager:
    """Enforces stop-loss, take-profit, isolated liquidation, capital limits, and max session loss."""

    def check_entry(
        self,
        config: BotConfig,
        available_cash: float,
        session_pnl_pct: float,
        has_open_position: bool,
        custom_amount_usdt: float | None = None,
    ) -> RiskCheckResult:
        if has_open_position:
            return RiskCheckResult(False, "Ya existe una posición abierta en este ciclo")

        if session_pnl_pct <= -abs(config.max_session_loss_pct):
            return RiskCheckResult(
                False,
                f"Límite de pérdida de sesión alcanzado ({session_pnl_pct:.2f}% ≤ -{config.max_session_loss_pct:.2f}%)",
            )

        desired = custom_amount_usdt if custom_amount_usdt is not None else config.trade_amount_usdt
        order_amount = min(desired, available_cash)
        if order_amount < 5.0:
            return RiskCheckResult(False, f"Margen insuficiente para operar (${available_cash:.2f} USDT)")

        return RiskCheckResult(True, "OK", order_amount_usdt=order_amount)

    def calculate_levels(
        self,
        entry_price: float,
        config: BotConfig,
        side: str = "LONG",
        atr: float | None = None,
    ) -> tuple[float, float, float | None]:
        if config.use_atr_sl_tp and atr is not None and atr > 0:
            if is_short_side(side):
                sl = round(entry_price + config.atr_sl_mult * atr, 6)
                tp = round(max(0.000001, entry_price - config.atr_tp_mult * atr), 6)
            else:
                sl = round(max(0.000001, entry_price - config.atr_sl_mult * atr), 6)
                tp = round(entry_price + config.atr_tp_mult * atr, 6)
        elif is_short_side(side):
            sl = round(entry_price * (1.0 + config.stop_loss_pct / 100.0), 6)
            tp = round(entry_price * (1.0 - config.take_profit_pct / 100.0), 6)
        else:
            sl = round(entry_price * (1.0 - config.stop_loss_pct / 100.0), 6)
            tp = round(entry_price * (1.0 + config.take_profit_pct / 100.0), 6)
        liq = calc_liquidation_price(entry_price, config.leverage, side)
        return sl, tp, liq

    def update_trailing_stop(self, position: Trade, current_price: float, trailing_stop_pct: float) -> bool:
        """Tightens stop_loss in the profitable direction. Returns True if stop_loss moved."""
        if trailing_stop_pct <= 0:
            return False
        short = is_short_side(position.side)
        if short:
            candidate = round(current_price * (1.0 + trailing_stop_pct / 100.0), 6)
            if position.stop_loss is None or candidate < position.stop_loss:
                position.stop_loss = candidate
                return True
        else:
            candidate = round(current_price * (1.0 - trailing_stop_pct / 100.0), 6)
            if position.stop_loss is None or candidate > position.stop_loss:
                position.stop_loss = candidate
                return True
        return False

    def check_exit_triggers(self, position: Trade, current_price: float) -> tuple[bool, bool, str]:
        """Returns (triggered, is_liquidation, reason)."""
        short = is_short_side(position.side)

        if position.liquidation_price is not None:
            if (not short and current_price <= position.liquidation_price) or (
                short and current_price >= position.liquidation_price
            ):
                return (
                    True,
                    True,
                    f"LIQUIDACIÓN {position.leverage}x ({current_price:.4f} vs liq {position.liquidation_price:.4f})",
                )

        if position.stop_loss is not None:
            if (not short and current_price <= position.stop_loss) or (
                short and current_price >= position.stop_loss
            ):
                return (
                    True,
                    False,
                    f"Stop Loss alcanzado ({current_price:.4f} / SL {position.stop_loss:.4f})",
                )

        if position.take_profit is not None:
            if (not short and current_price >= position.take_profit) or (
                short and current_price <= position.take_profit
            ):
                return (
                    True,
                    False,
                    f"Take Profit alcanzado ({current_price:.4f} / TP {position.take_profit:.4f})",
                )

        return False, False, ""
