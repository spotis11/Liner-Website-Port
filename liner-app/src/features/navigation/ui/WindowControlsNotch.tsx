import { motion } from "framer-motion";
import { Notch, type NotchProps } from "@/shared/ui";
import { useWindowState } from "../hooks/useWindowState";
import WindowControls, {
  WINDOW_CONTROLS_LAYOUT_ID,
  WINDOW_CONTROLS_MORPH,
} from "./WindowControls";

interface WindowControlsNotchProps {
  tone?: NotchProps["tone"];
  blur?: boolean;
}

export default function WindowControlsNotch({
  tone,
  blur,
}: WindowControlsNotchProps) {
  // website port: the notch pill only ever hosted the fake window
  // controls — nothing to show without the desktop bridge
  if (typeof window !== "undefined" && !window.linerElectron) return null;
  const { usesNativeControls } = useWindowState();
  if (usesNativeControls) return null;
  return (
    <motion.div
      layoutId={WINDOW_CONTROLS_LAYOUT_ID}
      transition={WINDOW_CONTROLS_MORPH}
      data-no-window-drag
      data-no-tooltip="true"
      // the web shell's shim hides the whole capsule through this attribute
      // (a browser has no window to minimize/maximize/close); the desktop app
      // never runs the shim, so the controls stay untouched there
      data-window-controls
    >
      <Notch align="end" tone={tone} blur={blur}>
        <WindowControls bare />
      </Notch>
    </motion.div>
  );
}
