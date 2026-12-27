import { useEffect, useId, useRef, useState } from 'react';

const PRESETS = [90, 250, 1000, 10000];

interface ResetPaperDialogProps {
  open: boolean;
  currentInitialCapital: number;
  onConfirm: (initialCapital: number) => void;
  onCancel: () => void;
}

export function ResetPaperDialog({
  open,
  currentInitialCapital,
  onConfirm,
  onCancel,
}: ResetPaperDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const inputId = useId();
  const [amount, setAmount] = useState<number>(currentInitialCapital || 90);

  useEffect(() => {
    if (open) {
      setAmount(currentInitialCapital || 90);
    }
  }, [open, currentInitialCapital]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleClose = () => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const choice = dialog.returnValue;
    dialog.returnValue = '';
    if (choice === 'confirm') {
      const safe = Math.max(10, Number(amount) || 90);
      onConfirm(safe);
    } else {
      onCancel();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog"
      aria-labelledby={titleId}
      onClose={handleClose}
    >
      <h1 id={titleId}>Reiniciar cuenta Paper</h1>
      <p style={{ marginBottom: 12 }}>
        Se eliminará el historial de operaciones y logs locales en SQLite y tu saldo virtual empezará con el capital que elijas.
      </p>

      <div className="preset-row" style={{ marginBottom: 10 }} role="group" aria-label="Capital inicial rápido">
        {PRESETS.map((val) => (
          <button
            key={val}
            type="button"
            className={`preset-btn mono ${Number(amount) === val ? 'active' : ''}`}
            onClick={() => setAmount(val)}
          >
            ${val.toLocaleString('en-US')}
          </button>
        ))}
      </div>

      <div className="field" style={{ marginBottom: 16 }}>
        <label htmlFor={inputId}>Capital inicial personalizado (USDT)</label>
        <input
          id={inputId}
          type="number"
          min={10}
          max={10000000}
          step="10"
          className="input mono"
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value))}
        />
      </div>

      <form method="dialog" className="dialog-actions">
        <button type="submit" value="cancel" className="btn" autoFocus>
          Cancelar
        </button>
        <button type="submit" value="confirm" className="btn btn-primary">
          Reiniciar con ${(Math.max(10, Number(amount) || 90)).toLocaleString('en-US')}
        </button>
      </form>
    </dialog>
  );
}
