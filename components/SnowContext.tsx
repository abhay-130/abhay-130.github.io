import React, { createContext, useContext } from 'react';

interface SnowContextValue {
  snowEnabled: boolean;
  toggleSnow: () => void;
}

export const SnowContext = createContext<SnowContextValue>({
  snowEnabled: true,
  toggleSnow: () => {},
});

export const useSnow = () => useContext(SnowContext);
