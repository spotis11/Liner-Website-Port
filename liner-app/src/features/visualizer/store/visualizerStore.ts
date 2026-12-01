import { create } from "zustand";
import { persist } from "zustand/middleware";

export type VisualizerMode = "off" | "bars" | "wave";

export interface VisualizerState {
  mode: VisualizerMode;
  setMode: (mode: VisualizerMode) => void;
  toggleMode: () => void;
}

export const useVisualizerStore = create<VisualizerState>()(
  persist(
    (set) => ({
      // the sound-wave visualizer ships ON again (2.2.0 rebuild dropped it) —
      // the wave is the look users remember from the pre-rebuild port
      mode: "wave",
      setMode: (mode) => set({ mode }),
      toggleMode: () =>
        set((s) => ({
          mode:
            s.mode === "bars"
              ? "wave"
              : s.mode === "wave"
                ? "off"
                : "bars",
        })),
    }),
    {
      name: "liner_visualizer_v1",
    },
  ),
);
