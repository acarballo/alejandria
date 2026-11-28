export interface ConfirmOptions {
  title?: string;
  message: string;
  details?: string[];
  acknowledgement?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface ConfirmState extends ConfirmOptions {
  open: boolean;
  acknowledged: boolean;
  resolve?: (value: boolean) => void;
}

class ConfirmStore {
  state = $state<ConfirmState>({ open: false, message: '', acknowledged: false });

  ask(options: ConfirmOptions): Promise<boolean> {
    this.state.resolve?.(false);

    return new Promise<boolean>((resolve) => {
      this.state = {
        open: true,
        title: options.title ?? 'Confirmar',
        message: options.message,
        details: options.details ?? [],
        acknowledgement: options.acknowledgement,
        confirmLabel: options.confirmLabel ?? 'Aceptar',
        cancelLabel: options.cancelLabel ?? 'Cancelar',
        danger: options.danger ?? false,
        acknowledged: false,
        resolve,
      };
    });
  }

  setAcknowledged(value: boolean): void {
    this.state.acknowledged = value;
  }

  accept(): void {
    if (this.state.acknowledgement && !this.state.acknowledged) {
      return;
    }
    this.close(true);
  }

  cancel(): void {
    this.close(false);
  }

  private close(value: boolean): void {
    const resolve = this.state.resolve;
    this.state = { open: false, message: '', acknowledged: false };
    resolve?.(value);
  }
}

export const confirmDialog = new ConfirmStore();

export function askConfirm(options: ConfirmOptions): Promise<boolean> {
  return confirmDialog.ask(options);
}
