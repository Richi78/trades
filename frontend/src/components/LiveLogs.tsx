import { useState } from 'react';
import type { BotLog } from '../types';

interface LiveLogsProps {
  logs: BotLog[];
}

const LEVELS = ['ALL', 'TRADE', 'SIGNAL', 'WARN', 'ERROR', 'INFO'] as const;

export function LiveLogs({ logs }: LiveLogsProps) {
  const [filter, setFilter] = useState<(typeof LEVELS)[number]>('ALL');

  const filtered = filter === 'ALL' ? logs : logs.filter((l) => l.level === filter);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {LEVELS.map((lvl) => (
          <button
            key={lvl}
            type="button"
            className={`btn btn-sm ${filter === lvl ? 'btn-primary' : ''}`}
            onClick={() => setFilter(lvl)}
          >
            {lvl}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">Sin eventos para el filtro seleccionado.</div>
      ) : (
        <div className="logs-list mono" role="log" aria-live="polite">
          {filtered.map((entry) => {
            const time = new Date(entry.timestamp).toLocaleTimeString('es-AR', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            });
            return (
              <div key={entry.id} className="log-row">
                <span className="log-time">{time}</span>
                <span className={`log-lvl log-lvl-${entry.level}`}>{entry.level}</span>
                <span style={{ color: 'var(--text-primary)', wordBreak: 'break-word' }}>
                  {entry.message}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
