import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { debouncedStorage } from "@/shared/utils/storage";

// Off by default: the splash holds the screen for 30 seconds, so it is opt-in.
interface BootSplashState {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
}

export const useBootSplashStore = create<BootSplashState>()(
  persist(
    (set) => ({
      enabled: false,
      setEnabled: (enabled) => set({ enabled }),
    }),
    {
      name: "liner_boot_splash_v1",
      storage: createJSONStorage(() => debouncedStorage),
    },
  ),
);
