import { DOCUMENT, inject, Injectable } from '@angular/core';

export type MapLibre = typeof import('maplibre-gl');

/**
 * Loads MapLibre GL the first time a map is shown. It is large (about 280 kB
 * compressed, plus its 150 kB worker), so no other screen downloads it. Its
 * worker and stylesheet are copied as assets by the build (`project.json`):
 * MapLibre looks for its worker next to its own file, which bundling moves.
 * Replaced in tests, where there is no WebGL.
 */
@Injectable({ providedIn: 'root' })
export class MapLibreLoader {
  private readonly document = inject(DOCUMENT);
  private loading: Promise<MapLibre> | null = null;

  load(): Promise<MapLibre> {
    this.loading ??= this.import().catch((error: unknown) => {
      this.loading = null; // let the next map try again, for example once back online
      throw error;
    });
    return this.loading;
  }

  private async import(): Promise<MapLibre> {
    this.addStylesheet(this.assetUrl('maplibre/maplibre-gl.css'));
    const maplibre = await import('maplibre-gl');
    maplibre.setWorkerUrl(
      this.assetUrl(`maplibre/maplibre-gl-worker.mjs?v=${maplibre.getVersion()}`),
    );
    return maplibre;
  }

  private assetUrl(path: string): string {
    return new URL(path, this.document.baseURI).href;
  }

  private addStylesheet(href: string): void {
    if (this.document.querySelector(`link[href="${href}"]`)) return;
    const link = this.document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    this.document.head.appendChild(link);
  }
}
