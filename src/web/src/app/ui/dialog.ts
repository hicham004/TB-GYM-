import { DOCUMENT } from '@angular/common';
import { Dialog as CdkDialog, DialogRef } from '@angular/cdk/dialog';
import { inject, Injectable, TemplateRef } from '@angular/core';
import {
  applyModalMode,
  guardClose,
  guardedConfig,
  ModalData,
  modalDirection,
  modalPaneClasses,
  ModalOptions,
  ModalSurface,
  requestModalClose,
} from './modal-surface';

let nextDialogId = 0;

/** Opens a centred modal. The template receives its `DialogRef` as `let-dialog`. */
@Injectable({ providedIn: 'root' })
export class UiDialog {
  private readonly cdkDialog = inject(CdkDialog);
  private readonly document = inject(DOCUMENT);

  open<R = unknown>(
    content: TemplateRef<unknown>,
    options: ModalOptions,
  ): DialogRef<R, ModalSurface> {
    const id = `tb-dialog-${++nextDialogId}`;
    const data: ModalData = {
      content,
      title: options.title,
      titleId: `${id}-title`,
      closeLabel: options.closeLabel ?? 'Close',
    };

    const ref = this.cdkDialog.open<R, ModalData, ModalSurface>(ModalSurface, {
      id,
      data,
      role: 'dialog',
      ariaModal: true,
      ariaLabelledBy: data.titleId,
      autoFocus: options.initialFocus ?? 'first-heading',
      restoreFocus: true,
      hasBackdrop: true,
      backdropClass: 'tb-modal-backdrop',
      panelClass: modalPaneClasses('dialog', options),
      direction: modalDirection(this.document, options.direction),
      width: 'min(28rem, calc(100vw - 2rem))',
      maxHeight: 'calc(100dvh - 2rem)',
      closeOnNavigation: options.closeOnNavigation ?? true,
      ...guardedConfig(options),
    });
    applyModalMode(ref, options.mode);
    guardClose(ref, data, options.canClose);
    return ref;
  }

  /**
   * Closes the newest of the kit's modals, a dialog or a sheet, as its close button does (a sheet holding typed
   * work asks first), and says whether one was open. The player's Back closes what is on top of it so (CX05b).
   */
  closeTop(): boolean {
    const top = this.cdkDialog.openDialogs.at(-1);
    if (!top) return false;
    requestModalClose(top);
    return true;
  }
}
