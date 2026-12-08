import type { TileDesktopApi } from '../shared/ipc';

declare global {
  interface Window {
    tileApi: TileDesktopApi;
  }
}

export {};
