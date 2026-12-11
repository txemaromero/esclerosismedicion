import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { encode } from 'uqr';

/** Modules of light margin the QR standard asks for around the code. */
const QUIET_ZONE = 4;

/**
 * QR code drawn as a single SVG path: no canvas and no inline script, so it works under the
 * strict Content-Security-Policy (D-076, D-082). Black on white whatever the theme, as readers
 * expect.
 */
@Component({
  selector: 'em-qr-code',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      shape-rendering="crispEdges"
      [attr.viewBox]="viewBox()"
      [attr.aria-label]="label()"
    >
      <rect width="100%" height="100%" fill="#ffffff" />
      <path fill="#000000" [attr.d]="path()" />
    </svg>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
      max-width: 240px;
    }
    svg {
      display: block;
      width: 100%;
      height: auto;
    }
  `,
})
export class QrCode {
  /** Text to encode (an `otpauth://` URI). */
  readonly value = input.required<string>();
  /** Accessible name of the image. */
  readonly label = input.required<string>();

  private readonly qr = computed(() => encode(this.value(), { ecc: 'M', border: QUIET_ZONE }));
  protected readonly viewBox = computed(
    () => `0 0 ${String(this.qr().size)} ${String(this.qr().size)}`,
  );
  /** One 1×1 square per dark module. */
  protected readonly path = computed(() =>
    this.qr()
      .data.flatMap((row, y) =>
        row.map((dark, x) => (dark ? `M${String(x)} ${String(y)}h1v1h-1z` : '')),
      )
      .join(''),
  );
}
