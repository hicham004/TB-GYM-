import { DOCUMENT } from '@angular/common';
import { Dialog as CdkDialog, DialogRef } from '@angular/cdk/dialog';
import { Overlay, PositionStrategy } from '@angular/cdk/overlay';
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
} from './modal-surface';

let nextSheetId = 0;

/** From this width a sheet opens in the middle of the window, as a dialog does (F3). */
const CENTRED_QUERY = '(min-width: 48rem)';

/** The pane's class while the sheet sits on the bottom edge: its looks and safe-area padding go with it. */
const BOTTOM_CLASS = 'tb-modal-pane--bottom';

/**
 * Opens a sheet with the same keyboard and focus contract as a dialog: on a phone it rises from the bottom
 * edge, on a wide window it opens in the middle, and an open sheet follows the window across that width.
 */
@Injectable({ providedIn: 'root' })
export class UiSheet {
  private readonly cdkDialog = inject(CdkDialog);
  private readonly overlay = inject(Overlay);
  private readonly document = inject(DOCUMENT);

  open<R = unknown>(
    content: TemplateRef<unknown>,
    options: ModalOptions,
  ): DialogRef<R, ModalSurface> {
    const id = `tb-sheet-${++nextSheetId}`;
    const data: ModalData = {
      content,
      title: options.title,
      titleId: `${id}-title`,
      closeLabel: options.closeLabel ?? 'Close',
    };
    const wide = this.document.defaultView?.matchMedia?.(CENTRED_QUERY);
    const centred = wide?.matches === true;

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
      panelClass: [...modalPaneClasses('sheet', options), ...(centred ? [] : [BOTTOM_CLASS])],
      direction: modalDirection(this.document, options.direction),
      positionStrategy: this.place(centred),
      // The overlay's width, not the viewport's: 100vw counts a page scrollbar the sheet would run under.
      width: '100%',
      maxWidth: '40rem',
      maxHeight: '90dvh',
      closeOnNavigation: options.closeOnNavigation ?? true,
      ...guardedConfig(options),
    });
    applyModalMode(ref, options.mode);
    guardClose(ref, data, options.canClose);
    if (wide) this.follow(ref, wide);
    return ref;
  }

  /** In the middle of the window, as the dialog's own place, or centred on the bottom edge. */
  private place(centred: boolean): PositionStrategy {
    const across = this.overlay.position().global().centerHorizontally();
    return centred ? across.centerVertically() : across.bottom('0');
  }

  /** A sheet open while the window crosses the width moves to the other form, until it closes. */
  private follow<R>(ref: DialogRef<R, ModalSurface>, wide: MediaQueryList): void {
    const onChange = (event: MediaQueryListEvent) => {
      ref.overlayRef.updatePositionStrategy(this.place(event.matches));
      if (event.matches) ref.overlayRef.removePanelClass(BOTTOM_CLASS);
      else ref.overlayRef.addPanelClass(BOTTOM_CLASS);
    };
    wide.addEventListener('change', onChange);
    ref.closed.subscribe(() => wide.removeEventListener('change', onChange));
  }
}
