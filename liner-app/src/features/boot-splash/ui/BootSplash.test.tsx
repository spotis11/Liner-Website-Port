import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BootSplash } from "./BootSplash";
import { useBootSplashStore } from "../store/bootSplashStore";
import { BOOT_SPLASH_LEAVE_MS, BOOT_SPLASH_MS } from "../lib/bootSplashTimeline";

let root: Root;
let container: HTMLDivElement;

const splash = () => container.querySelector('[role="status"]');

beforeEach(() => {
  vi.useFakeTimers();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe("BootSplash", () => {
  it("renders nothing while disabled", () => {
    useBootSplashStore.setState({ enabled: false });
    act(() => root.render(<BootSplash />));
    expect(splash()).toBeNull();
  });

  it("covers the screen for 30 seconds, then is gone after the fade", async () => {
    useBootSplashStore.setState({ enabled: true });
    act(() => root.render(<BootSplash />));
    expect(splash()).not.toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(BOOT_SPLASH_MS - 1_000));
    expect(splash()).not.toBeNull();
    expect((splash() as HTMLElement).style.opacity).toBe("1");

    await act(() => vi.advanceTimersByTimeAsync(1_000 + 250));
    expect((splash() as HTMLElement | null)?.style.opacity).toBe("0");

    await act(() => vi.advanceTimersByTimeAsync(BOOT_SPLASH_LEAVE_MS + 500));
    expect(splash()).toBeNull();
  });
});
