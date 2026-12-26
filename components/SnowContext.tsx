import React, { createContext, useContext } from 'react';

export type SnowCapVariant = 'header' | 'card' | 'compact' | 'pill';

export interface SnowSettings {
  flakeAmount: number; // 20 - 200
  pileHeight: number; // 4 - 28 (px multiplier baseline)
  buildupSpeed: number; // 0.2 - 3.0
  groundDepth: number; // 0 - 52 (px)
}

export const DEFAULT_SNOW_SETTINGS: SnowSettings = {
  flakeAmount: 105,
  pileHeight: 14,
  buildupSpeed: 1.0,
  groundDepth: 22,
};

export interface SnowSurfaceEntry {
  id: string;
  el: HTMLElement;
  variant: SnowCapVariant;
  seed: number;
}

export interface SnowContextValue {
  snowEnabled: boolean;
  toggleSnow: () => void;
  settings: SnowSettings;
  updateSettings: (partial: Partial<SnowSettings>) => void;
  controlsOpen: boolean;
  setControlsOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  fillSignal: number;
  clearSignal: number;
  triggerFillNow: () => void;
  triggerClear: () => void;
  registerSurface: (entry: SnowSurfaceEntry) => void;
  unregisterSurface: (id: string) => void;
}

export const SnowContext = createContext<SnowContextValue>({
  snowEnabled: true,
  toggleSnow: () => {},
  settings: DEFAULT_SNOW_SETTINGS,
  updateSettings: () => {},
  controlsOpen: false,
  setControlsOpen: () => {},
  fillSignal: 0,
  clearSignal: 0,
  triggerFillNow: () => {},
  triggerClear: () => {},
  registerSurface: () => {},
  unregisterSurface: () => {},
});

export const useSnow = () => useContext(SnowContext);
