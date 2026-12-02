import { createContext } from 'react';
export const screens = {
  overview: 'Overview',
  decisions: 'Decisions',
  map: 'Impact map',
  cases: 'Resolution cases',
  commitments: 'Commitments',
  dependencies: 'Dependency workspaces',
  work: 'My work',
  timeline: 'Consequence timeline',
  data: 'Data and lifecycle',
} as const;
export type Screen = keyof typeof screens;
export const Navigation = createContext<
  { screen: Screen; select: (screen: Screen) => void } | undefined
>(undefined);
