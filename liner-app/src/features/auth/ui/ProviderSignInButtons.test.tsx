import React, { act } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "@/shared/ui/Toast";
import { ProviderSignInButtons } from "./ProviderSignInButtons";

// the shared/ui barrel pulls StorageTab, whose top-level lottie-web import
// touches a canvas the browserless test DOM does not provide — stub it out
vi.mock("lottie-web", () => ({ default: {} }));
vi.mock("lottie-web/build/player/lottie_light", () => ({
  default: { loadAnimation: vi.fn(() => ({ destroy: vi.fn() })) },
  useLottie: vi.fn(),
}));

// @ts-expect-error - act support flag in vitest browserless DOM environment
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mockStart = vi.fn();
const mockCancel = vi.fn();
const mockConnect = vi.fn();
const mockFinishSignUp = vi.fn();

let mockState: {
  waitingFor: "google" | "discord" | null;
  starting: "google" | "discord" | null;
  error:
    | "cancelled"
    | "expired"
    | "failed"
    | "not_configured"
    | "blocked"
    | "offline"
    | null;
  link: null;
  signUp: null;
};

vi.mock("../hooks/useProviderSignIn", () => ({
  useProviderSignIn: () => ({
    ...mockState,
    start: mockStart,
    connect: mockConnect,
    finishSignUp: mockFinishSignUp,
    cancel: mockCancel,
  }),
}));

vi.mock("@/languages", () => {
  const strings: Record<string, string> = {
    "login.providers.or": "or",
    "login.providers.google": "Google",
    "login.providers.waiting": "Finish signing in in your browser.",
    "login.providers.errors.cancelled": "Sign-in was cancelled in the browser",
    "common.cancel": "Cancel",
  };
  return {
    useTranslation: () => ({
      locale: "en",
      t: (key: string) => strings[key] ?? key,
    }),
  };
});

vi.mock("framer-motion", () => ({
  useMotionValue: (value: number) => ({ get: () => value, stop: () => {} }),
  AnimatePresence: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  motion: {
    div: React.forwardRef<HTMLDivElement, Record<string, unknown>>(
      ({ children, className, style, ...rest }, ref) => {
        const clean: Record<string, unknown> = { ...rest };
        delete clean.layout;
        delete clean.initial;
        delete clean.animate;
        delete clean.exit;
        delete clean.transition;
        delete clean.drag;
        delete clean.dragConstraints;
        delete clean.dragElastic;
        delete clean.onDragStart;
        delete clean.onDragEnd;
        return (
          <div
            ref={ref}
            className={className as string | undefined}
            style={style as React.CSSProperties | undefined}
            {...(clean as React.HTMLAttributes<HTMLDivElement>)}
          >
            {children as React.ReactNode}
          </div>
        );
      },
    ),
  },
}));

describe("ProviderSignInButtons", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    mockState = {
      waitingFor: null,
      starting: null,
      error: null,
      link: null,
      signUp: null,
    };
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  function renderButtons(tick = 0) {
    return act(async () => {
      root.render(
        <MemoryRouter>
          <ToastProvider>
            <ProviderSignInButtons
              key={0}
              disabled={tick === -1}
              onSignedIn={vi.fn()}
            />
          </ToastProvider>
        </MemoryRouter>,
      );
    });
  }

  it("shows the inline waiting text while the provider sign-in runs", async () => {
    await renderButtons(0);
    mockState.waitingFor = "google";
    await renderButtons(1);

    // the waiting hint is inline under the provider row (not a toast)
    expect(container.textContent).toContain("Google");
    expect(container.textContent).toContain(
      "Finish signing in in your browser.",
    );
  });

  it("drops the waiting text and shows the error toast on failure", async () => {
    await renderButtons(0);
    mockState.waitingFor = "discord";
    await renderButtons(1);
    expect(container.textContent).toContain(
      "Finish signing in in your browser.",
    );

    mockState.waitingFor = null;
    mockState.error = "cancelled";
    await renderButtons(2);

    expect(container.textContent).not.toContain(
      "Finish signing in in your browser.",
    );
    const toastText = container.querySelector("[data-toast]")?.textContent;
    expect(toastText).toContain("Sign-in was cancelled in the browser");
  });
});
