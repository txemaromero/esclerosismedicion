import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { BVMT_CONFIG, SDMT_CONFIG, type TestMode } from '@esclerosismedicion/shared';
import { firstValueFrom } from 'rxjs';

/** One replaceable stimulus (SDMT symbol, BVMT-R figure) of a manifest. */
export interface StimulusAsset {
  id: string;
  file: string;
}

interface StimulusManifest {
  real: StimulusAsset[];
  trial: StimulusAsset[];
}

/**
 * Loads the SDMT symbols and BVMT-R figures from their manifests in `assets/`, so the hospital
 * can replace the provisional material without rebuilding the app.
 */
@Injectable({ providedIn: 'root' })
export class TestAssetsService {
  private readonly http = inject(HttpClient);
  private readonly cache = new Map<string, Promise<StimulusManifest>>();

  sdmtSymbols(mode: TestMode): Promise<StimulusAsset[]> {
    return this.load('assets/sdmt/manifest.json', mode, SDMT_CONFIG.symbolsInKey);
  }

  bvmtFigures(mode: TestMode): Promise<StimulusAsset[]> {
    return this.load('assets/bvmt/manifest.json', mode, BVMT_CONFIG.figures);
  }

  private async load(url: string, mode: TestMode, expected: number): Promise<StimulusAsset[]> {
    let manifest = this.cache.get(url);
    if (!manifest) {
      manifest = firstValueFrom(this.http.get<StimulusManifest>(url));
      this.cache.set(url, manifest);
      // A failed download is retried on the next attempt.
      manifest.catch(() => this.cache.delete(url));
    }
    const items = (await manifest)[mode];
    if (items.length !== expected || new Set(items.map((item) => item.id)).size !== expected) {
      throw new Error(`${url}: the ${mode} set must have ${expected} distinct items`);
    }
    return items;
  }
}
