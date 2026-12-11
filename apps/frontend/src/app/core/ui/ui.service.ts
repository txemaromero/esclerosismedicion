import { inject, Injectable, type Type } from '@angular/core';
import { AlertController } from '@ionic/angular/alert-controller';
import { LoadingController } from '@ionic/angular/loading-controller';
import { ModalController } from '@ionic/angular/modal-controller';
import { ToastController } from '@ionic/angular/toast-controller';
import { ES } from '../../i18n/es';

/** Thin wrapper over Ionic overlays, with consistent texts and accessibility. */
@Injectable({ providedIn: 'root' })
export class UiService {
  private readonly alerts = inject(AlertController);
  private readonly toasts = inject(ToastController);
  private readonly loadings = inject(LoadingController);
  private readonly modals = inject(ModalController);

  /** Informative alert with a single "Aceptar" button. Resolves when closed. */
  async alert(header: string, message: string | string[]): Promise<void> {
    const alert = await this.alerts.create({
      header,
      message: Array.isArray(message) ? message.join('\n') : message,
      buttons: [ES.common.accept],
      cssClass: 'em-alert',
    });
    await alert.present();
    await alert.onDidDismiss();
  }

  /** Yes/no question. Resolves to true when confirmed. */
  async confirm(options: {
    header: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
  }): Promise<boolean> {
    const alert = await this.alerts.create({
      header: options.header,
      message: options.message,
      cssClass: 'em-alert',
      buttons: [
        { text: options.cancelText ?? ES.common.cancel, role: 'cancel' },
        { text: options.confirmText ?? ES.common.accept, role: 'confirm' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    return role === 'confirm';
  }

  async toast(message: string, color: 'success' | 'danger' | 'medium' = 'success'): Promise<void> {
    const toast = await this.toasts.create({
      message,
      color,
      duration: 3500,
      position: 'bottom',
      swipeGesture: 'vertical',
    });
    await toast.present();
  }

  /**
   * Opens `component` in a modal and resolves when it closes (with its dismiss data). `wide`
   * makes it use most of a desktop screen (image comparison); on phones modals are full screen.
   */
  async openModal<T = unknown>(
    component: Type<unknown>,
    componentProps: Record<string, unknown> = {},
    { wide = false }: { wide?: boolean } = {},
  ): Promise<T | undefined> {
    const cssClass = wide ? ['em-modal', 'em-modal-wide'] : 'em-modal';
    const modal = await this.modals.create({ component, componentProps, cssClass });
    await modal.present();
    const { data } = await modal.onDidDismiss<T>();
    return data;
  }

  /** Runs `task` while showing a blocking spinner with `message`. */
  async withLoading<T>(message: string, task: () => Promise<T>): Promise<T> {
    const loading = await this.loadings.create({ message, spinner: 'crescent' });
    await loading.present();
    try {
      return await task();
    } finally {
      await loading.dismiss();
    }
  }
}
