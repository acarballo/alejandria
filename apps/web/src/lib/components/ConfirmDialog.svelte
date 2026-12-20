<script lang="ts">
  import { confirmDialog } from '#lib/stores/confirm.svelte.js';

  let dialog: HTMLDialogElement;

  $effect(() => {
    if (confirmDialog.state.open) {
      if (dialog && !dialog.open) {
        dialog.showModal();
      }
    } else if (dialog?.open) {
      dialog.close();
    }
  });

  function accept(): void {
    confirmDialog.accept();
  }

  function cancel(): void {
    confirmDialog.cancel();
  }

  function handleCancel(event: Event): void {
    event.preventDefault();
    cancel();
  }

  function handleBackdrop(event: MouseEvent): void {
    if (event.target === dialog) {
      cancel();
    }
  }
</script>

<dialog
  bind:this={dialog}
  class="confirm-dialog"
  aria-labelledby="confirm-title"
  aria-describedby="confirm-message"
  oncancel={handleCancel}
  onclick={handleBackdrop}
>
  {#if confirmDialog.state.open}
    <div class="confirm-body">
      <h2 id="confirm-title" class="confirm-title">
        {confirmDialog.state.title ?? 'Confirmar'}
      </h2>
      <p id="confirm-message" class="confirm-message">{confirmDialog.state.message}</p>

      {#if confirmDialog.state.details?.length}
        <ul class="confirm-details">
          {#each confirmDialog.state.details as detail, index (index)}
            <li>{detail}</li>
          {/each}
        </ul>
      {/if}

      {#if confirmDialog.state.acknowledgement}
        <label class="checkbox-row confirm-acknowledgement">
          <input
            type="checkbox"
            checked={confirmDialog.state.acknowledged}
            onchange={(event) => confirmDialog.setAcknowledged(event.currentTarget.checked)}
          />
          <span>{confirmDialog.state.acknowledgement}</span>
        </label>
      {/if}
    </div>
    <div class="confirm-actions">
      <button class="btn btn-ghost" type="button" onclick={cancel}>
        {confirmDialog.state.cancelLabel ?? 'Cancelar'}
      </button>
      <button
        class="btn"
        class:danger={confirmDialog.state.danger}
        type="button"
        onclick={accept}
        disabled={Boolean(confirmDialog.state.acknowledgement) && !confirmDialog.state.acknowledged}
      >
        {confirmDialog.state.confirmLabel ?? 'Aceptar'}
      </button>
    </div>
  {/if}
</dialog>
