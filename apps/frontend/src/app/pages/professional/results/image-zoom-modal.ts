import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { IonButton } from '@ionic/angular/ion-button';
import { IonButtons } from '@ionic/angular/ion-buttons';
import { IonContent } from '@ionic/angular/ion-content';
import { IonHeader } from '@ionic/angular/ion-header';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonTitle } from '@ionic/angular/ion-title';
import { IonToolbar } from '@ionic/angular/ion-toolbar';
import { ModalController } from '@ionic/angular/modal-controller';
import { addIcons } from 'ionicons';
import { addOutline, removeOutline } from 'ionicons/icons';
import { ES } from '../../../i18n/es';

export interface ZoomImage {
  src: string;
  caption: string;
}

const LEVELS = [100, 150, 200, 300] as const;

/** Full-screen comparison of the BVMT-R reference and drawing, with zoom. */
@Component({
  selector: 'em-image-zoom-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonContent, IonIcon],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>{{ t.zoomTitle }}</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="close()">{{ t.close }}</ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <div class="controls">
        <ion-button
          fill="outline"
          [disabled]="level() === 0"
          [attr.aria-label]="t.zoomOut"
          (click)="level.set(level() - 1)"
        >
          <ion-icon slot="icon-only" name="remove-outline" aria-hidden="true" />
        </ion-button>
        <span aria-live="polite">{{ t.zoomLevel(percent()) }}</span>
        <ion-button
          fill="outline"
          [disabled]="level() === lastLevel"
          [attr.aria-label]="t.zoomIn"
          (click)="level.set(level() + 1)"
        >
          <ion-icon slot="icon-only" name="add-outline" aria-hidden="true" />
        </ion-button>
      </div>
      <div class="images">
        @for (image of images(); track image.src) {
          <figure>
            <figcaption>{{ image.caption }}</figcaption>
            <div class="scroll">
              <img [src]="image.src" [alt]="image.caption" [style.width.%]="percent()" />
            </div>
          </figure>
        }
      </div>
    </ion-content>
  `,
  styles: `
    .controls {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.75rem;
      font-weight: 600;
    }
    .images {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 1rem;
    }
    figure {
      margin: 0;
    }
    figcaption {
      font-weight: 700;
      margin-bottom: 0.35rem;
    }
    .scroll {
      overflow: auto;
      max-height: 75vh;
      border: 1px solid #dfe7e8;
      border-radius: 8px;
      background: #ffffff;
    }
    img {
      display: block;
      max-width: none;
    }
  `,
})
export class ImageZoomModal {
  readonly images = input.required<ZoomImage[]>();

  protected readonly t = ES.proResults.bvmt;
  protected readonly lastLevel = LEVELS.length - 1;
  protected readonly level = signal(0);
  protected readonly percent = computed(() => LEVELS[this.level()] ?? 100);
  private readonly modalController = inject(ModalController);

  constructor() {
    addIcons({ addOutline, removeOutline });
  }

  protected close(): void {
    void this.modalController.dismiss();
  }
}
