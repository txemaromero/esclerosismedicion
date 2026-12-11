import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { jloLineAngleDeg, type TestType } from '@esclerosismedicion/shared';
import { ES } from '../../i18n/es';

const FAN_LINES = Array.from({ length: 11 }, (_, i) => {
  const angle = (jloLineAngleDeg(i + 1) * Math.PI) / 180;
  return { x2: 160 + 110 * Math.cos(angle), y2: 150 - 110 * Math.sin(angle) };
});

/**
 * Original schematic drawing of each test for its instructions page (no commercial stimuli). Decorative: the steps next to it carry the information.
 */
@Component({
  selector: 'em-test-illustration',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 320 170" role="img" [attr.aria-label]="label">
      <rect x="1" y="1" width="318" height="168" rx="14" fill="#f4f9fb" stroke="#cfe3ea" />
      @switch (type()) {
        @case ('pasat') {
          <path d="M40 70h18l22-18v66l-22-18H40z" fill="#00796b" />
          <path
            d="M92 66q10 19 0 38M102 56q18 29 0 58"
            stroke="#00796b"
            stroke-width="5"
            fill="none"
            stroke-linecap="round"
          />
          <text x="135" y="74" font-size="26" font-weight="700" fill="#37474f">3 → 5</text>
          @for (n of [6, 7, 8, 9]; track n; let i = $index) {
            <rect
              [attr.x]="135 + i * 40"
              y="96"
              width="34"
              height="34"
              rx="6"
              [attr.fill]="n === 8 ? '#2e7d32' : '#0277bd'"
            />
            <text [attr.x]="152 + i * 40" y="119" font-size="17" text-anchor="middle" fill="#fff">
              {{ n }}
            </text>
          }
        }
        @case ('sdmt') {
          @for (cell of [0, 1, 2, 3, 4]; track cell) {
            <rect
              [attr.x]="40 + cell * 50"
              y="22"
              width="44"
              height="60"
              fill="#fff"
              stroke="#90a4ae"
            />
            <text
              [attr.x]="62 + cell * 50"
              y="74"
              font-size="18"
              text-anchor="middle"
              fill="#37474f"
            >
              {{ cell + 1 }}
            </text>
            <rect
              [attr.x]="40 + cell * 50"
              y="96"
              width="44"
              height="60"
              fill="#e3f2fd"
              stroke="#90a4ae"
            />
          }
          <path
            d="M52 34h20v14H52zM108 34l12 14h-24zM152 41a8 8 0 1 0 16 0a8 8 0 1 0-16 0M202 34v14m-8-7h16M252 34l16 14m0-14l-16 14"
            stroke="#37474f"
            stroke-width="3"
            fill="none"
          />
          <path
            d="M58 110l12 14h-24zM154 117a8 8 0 1 0 16 0a8 8 0 1 0-16 0M108 108h20v14h-20z"
            stroke="#37474f"
            stroke-width="3"
            fill="none"
            transform="translate(0 0)"
          />
          <text x="62" y="148" font-size="18" text-anchor="middle" fill="#0277bd">2</text>
        }
        @case ('clnt') {
          <rect x="40" y="22" width="120" height="120" rx="10" fill="#fff" stroke="#90a4ae" />
          <circle cx="100" cy="72" r="26" fill="#ffca28" />
          <path
            d="M100 30v12M100 102v12M58 72h12M130 72h12"
            stroke="#ffca28"
            stroke-width="5"
            stroke-linecap="round"
          />
          <rect x="185" y="95" width="110" height="40" rx="10" fill="#0277bd" />
          <text x="240" y="121" font-size="15" font-weight="700" text-anchor="middle" fill="#fff">
            {{ texts.respond }}
          </text>
          <text x="240" y="70" font-size="22" font-weight="700" text-anchor="middle" fill="#2e7d32">
            {{ texts.answer }}
          </text>
        }
        @case ('cowat') {
          <text x="160" y="50" font-size="30" font-weight="800" text-anchor="middle" fill="#00796b">
            {{ texts.category }}
          </text>
          <rect
            x="30"
            y="70"
            width="260"
            height="84"
            rx="10"
            fill="#fff"
            stroke="#90a4ae"
            stroke-width="2"
          />
          @for (word of words; track word; let i = $index) {
            <rect
              [attr.x]="42 + (i % 3) * 82"
              [attr.y]="82 + (i >= 3 ? 34 : 0)"
              width="74"
              height="26"
              rx="6"
              fill="#e3f1f6"
            />
            <text
              [attr.x]="79 + (i % 3) * 82"
              [attr.y]="100 + (i >= 3 ? 34 : 0)"
              font-size="14"
              text-anchor="middle"
              fill="#37474f"
            >
              {{ word }}
            </text>
          }
        }
        @case ('bvmt') {
          @for (cell of [0, 1, 2, 3, 4, 5]; track cell) {
            <rect
              [attr.x]="70 + (cell % 2) * 92"
              [attr.y]="12 + (cell >= 4 ? 100 : cell >= 2 ? 50 : 0)"
              width="86"
              height="46"
              fill="#fff"
              stroke="#90a4ae"
            />
          }
          <g stroke="#37474f" stroke-width="3" fill="none">
            <path d="M95 22h36v26H95zM113 22v26" />
            <path d="M200 48l18-30 18 30zM200 36h36" />
            <circle cx="113" cy="85" r="13" />
            <path d="M100 85h26" />
            <path d="M190 72h46M190 85h46M190 98h46" />
            <path d="M98 148l15-26 15 26M106 136h14" />
            <path d="M205 122l22 26M227 122l-22 26" />
            <circle cx="216" cy="135" r="6" />
          </g>
        }
        @case ('jlo') {
          @for (line of fan; track $index) {
            <line
              x1="160"
              y1="150"
              [attr.x2]="line.x2"
              [attr.y2]="line.y2"
              stroke="#263238"
              stroke-width="3"
            />
          }
          <line
            x1="40"
            y1="40"
            x2="72"
            y2="22"
            stroke="#d32f2f"
            stroke-width="5"
            stroke-linecap="round"
          />
          <line
            x1="255"
            y1="20"
            x2="268"
            y2="52"
            stroke="#d32f2f"
            stroke-width="5"
            stroke-linecap="round"
          />
        }
      }
    </svg>
  `,
  styles: `
    :host {
      display: block;
    }
    svg {
      width: 100%;
      max-width: 420px;
      height: auto;
      display: block;
      margin: 0 auto;
    }
  `,
})
export class TestIllustration {
  readonly type = input.required<TestType>();

  protected readonly label = ES.testInfo.illustrationLabel;
  protected readonly fan = FAN_LINES;
  protected readonly words = ES.testInfo.illustration.words;
  protected readonly texts = {
    respond: ES.clnt.respond,
    answer: ES.testInfo.illustration.answer,
    category: ES.cowat.categories.animales,
  };
}
