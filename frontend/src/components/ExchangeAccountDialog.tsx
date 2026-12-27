import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { api } from '../api';
import type { ExchangeAccountOverview } from '../types';

interface ExchangeAccountDialogProps {
  open: boolean;
  activeSymbol: string;
  onClose: () => void;
}

export function ExchangeAccountDialog({
  open,
  activeSymbol,
  onClose,
}: ExchangeAccountDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [data, setData] = useState<ExchangeAccountOverview | null>(null);
  const [loading, setLoading] = useState(false);

  const loadAccount = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getExchangeAccount(activeSymbol);
      setData(res);
    } catch (err) {
      setData({
        connected: false,
        endpoint: 'https://demo-api.binance.com',
        mode: 'demo/testnet',
        can_trade: false,
        account_type: null,
        balances: [],
        recent_orders: [],
        error: err instanceof Error ? err.message : 'Error consultando el backend',
      });
    } finally {
      setLoading(false);
    }
  }, [activeSymbol]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      void loadAccount();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, loadAccount]);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (dialog) dialog.returnValue = '';
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog exchange-dialog"
      aria-labelledby={titleId}
      onClose={handleClose}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <h1 id={titleId} style={{ margin: 0 }}>
          Saldo y Órdenes reales en Binance ({activeSymbol})
        </h1>
        <button
          type="button"
          className="btn btn-sm"
          disabled={loading}
          onClick={() => void loadAccount()}
        >
          <RefreshCw size={14} />
          {loading ? 'Consultando...' : 'Refrescar'}
        </button>
      </div>

      {loading && !data && (
        <div className="empty-state">Consultando cuenta firmada en Binance...</div>
      )}

      {data && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {data.connected ? (
              <span className="badge badge-bull">
                <CheckCircle2 size={13} />
                Conectado OK
              </span>
            ) : (
              <span className="badge badge-bear">
                <XCircle size={13} />
                Sin conexión / Error
              </span>
            )}
            <span className="badge badge-neutral mono">{data.endpoint}</span>
            {data.connected && data.can_trade && (
              <span className="badge badge-accent">Trading habilitado</span>
            )}
            {data.account_type && (
              <span className="badge badge-neutral mono">{data.account_type}</span>
            )}
          </div>

          {data.error && (
            <div className="error-banner" role="alert">
              <span style={{ wordBreak: 'break-word' }}>{data.error}</span>
            </div>
          )}

          {data.connected && (
            <>
              <div>
                <h2 className="section-title" style={{ marginBottom: 8 }}>
                  Balances en billetera ({data.balances.length} activos con saldo)
                </h2>
                {data.balances.length === 0 ? (
                  <div className="empty-state" style={{ padding: 14 }}>
                    Sin activos con saldo mayor a 0.
                  </div>
                ) : (
                  <div className="balance-grid">
                    {data.balances.map((b) => (
                      <div key={b.asset} className={`balance-chip ${b.asset === 'USDT' ? 'highlight' : ''}`}>
                        <div className="mono" style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                          {b.asset}
                        </div>
                        <div className="mono" style={{ fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                          {b.free >= 1 ? b.free.toLocaleString('en-US', { maximumFractionDigits: 4 }) : b.free.toFixed(6)}
                        </div>
                        {b.locked > 0 && (
                          <div className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                            Bloqueado: {b.locked.toFixed(4)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h2 className="section-title" style={{ marginBottom: 8 }}>
                  Últimas órdenes en Binance — {activeSymbol}
                </h2>
                {data.recent_orders.length === 0 ? (
                  <div className="empty-state" style={{ padding: 14 }}>
                    Todavía no hay órdenes enviadas a Binance para {activeSymbol}.
                  </div>
                ) : (
                  <div tabIndex={0} role="region" aria-label="Órdenes en Binance" className="table-wrapper" style={{ maxBlockSize: 220 }}>
                    <table className="data-table">
                      <caption>Historial de órdenes devuelto por Binance</caption>
                      <thead>
                        <tr>
                          <th scope="col">Order ID</th>
                          <th scope="col">Lado</th>
                          <th scope="col">Estado</th>
                          <th scope="col">Cantidad</th>
                          <th scope="col">Precio prom.</th>
                          <th scope="col">Total USDT</th>
                          <th scope="col">Hora</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.recent_orders.map((o) => (
                          <tr key={o.order_id}>
                            <th scope="row" className="mono">#{o.order_id}</th>
                            <td data-label="Lado">
                              <span className={`badge ${o.side === 'BUY' ? 'badge-bull' : 'badge-bear'}`}>
                                {o.side}
                              </span>
                            </td>
                            <td data-label="Estado" className="mono">{o.status}</td>
                            <td data-label="Cantidad" className="mono">{o.executed_qty.toFixed(5)}</td>
                            <td data-label="Precio prom." className="mono">${o.avg_price.toFixed(4)}</td>
                            <td data-label="Total USDT" className="mono">${o.quote_qty.toFixed(2)}</td>
                            <td data-label="Hora" className="mono" style={{ color: 'var(--text-muted)' }}>
                              {new Date(o.time).toLocaleTimeString('es-AR', {
                                hour: '2-digit',
                                minute: '2-digit',
                                second: '2-digit',
                              })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      <form method="dialog" className="dialog-actions" style={{ marginTop: 18 }}>
        <button type="submit" value="close" className="btn" autoFocus>
          Cerrar
        </button>
      </form>
    </dialog>
  );
}
