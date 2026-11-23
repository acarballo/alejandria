export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface ConfirmState extends ConfirmOptions {
  open: boolean;
  resolve?: (value: boolean) => void;
}

class ConfirmStore {
  state = $state<ConfirmState>({ open: false, message: '' });

  ask(options: ConfirmOptions): Promise<boolean> {
    this.state.resolve?.(false);

    return new Promise<boolean>((resolve) => {
      this.state = {
        open: true,
        title: options.title ?? 'Confirmar',
        message: options.message,
        confirmLabel: options.confirmLabel ?? 'Aceptar',
        cancelLabel: options.cancelLabel ?? 'Cancelar',
        danger: options.danger ?? false,
        resolve,
      };
    });
  }

  accept(): void {
    this.close(true);
  }

  cancel(): void {
    this.close(false);
  }

  private close(value: boolean): void {
    const resolve = this.state.resolve;
    this.state = { open: false, message: '' };
    resolve?.(value);
  }
}

export const confirmDialog = new ConfirmStore();

export function askConfirm(options: ConfirmOptions): Promise<boolean> {
  return confirmDialog.ask(options);
}
