import type { Trade } from '../types';

interface TradesTableProps {
  trades: Trade[];
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function TradesTable({ trades }: TradesTableProps) {
  if (trades.length === 0) {
    return (
      <div className="empty-state">
        Todavía no hay operaciones registradas. Iniciá el bot o usá “Compra Manual” para probar el flujo.
      </div>
    );
  }

  return (
    <div
      tabIndex={0}
      role="region"
      aria-labelledby="trades-table-caption"
      className="table-wrapper"
    >
      <table className="data-table">
        <caption id="trades-table-caption">Historial de operaciones del bot</caption>
        <thead>
          <tr>
            <th scope="col">Par / ID</th>
            <th scope="col">Lado</th>
            <th scope="col">Estado</th>
            <th scope="col">Entrada</th>
            <th scope="col">Salida</th>
            <th scope="col">Cantidad</th>
            <th scope="col">PnL (USDT)</th>
            <th scope="col">Motivo</th>
            <th scope="col">Hora</th>
          </tr>
        </thead>
        <tbody>
          {trades.map((t) => {
            const pnlClass = t.status === 'OPEN' ? '' : t.pnl_usdt >= 0 ? 'text-bull' : 'text-bear';
            return (
              <tr key={t.id}>
                <th scope="row" className="mono">
                  #{t.id} {t.symbol}
                </th>
                <td data-label="Lado">
                  <span className={`badge mono ${t.side === 'SHORT' ? 'badge-bear' : 'badge-bull'}`}>
                    {t.side} {t.leverage}x
                  </span>
                </td>
                <td data-label="Estado">
                  <span className={`badge ${t.status === 'OPEN' ? 'badge-accent' : 'badge-neutral'}`}>
                    {t.status}
                  </span>
                </td>
                <td data-label="Entrada" className="mono">
                  ${t.entry_price.toFixed(4)}
                </td>
                <td data-label="Salida" className="mono">
                  {t.exit_price !== null ? `$${t.exit_price.toFixed(4)}` : '—'}
                </td>
                <td data-label="Cantidad" className="mono">
                  {t.quantity.toFixed(5)}
                </td>
                <td data-label="PnL" className={`mono ${pnlClass}`}>
                  {t.status === 'OPEN'
                    ? 'En curso'
                    : `${t.pnl_usdt >= 0 ? '+' : ''}$${t.pnl_usdt.toFixed(2)} (${t.pnl_pct >= 0 ? '+' : ''}${t.pnl_pct.toFixed(2)}%)`}
                </td>
                <td data-label="Motivo" style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' }} title={t.reason}>
                  {t.reason}
                </td>
                <td data-label="Hora" className="mono" style={{ color: 'var(--text-muted)' }}>
                  {formatDate(t.closed_at || t.opened_at)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
