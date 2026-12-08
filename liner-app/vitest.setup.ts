// jsdom gaps the browserless suites hit. Everything here is a no-op shim that
// only has to exist so module-scope canvas code evaluates — the real drawing
// happens in the browser.
//
//  - Path2D: LikeBurst's heart path and friends are constructed at module
//    scope; jsdom does not provide the class at all.
//  - lottie-web: StorageTab's clean-duck animation touches a 2d context at
//    import time (getContext() is not implemented in jsdom).
if (typeof globalThis.Path2D === "undefined") {
  class Path2DStub {
    moveTo(): void {}
    lineTo(): void {}
    bezierCurveTo(): void {}
    quadraticCurveTo(): void {}
    arc(): void {}
    arcTo(): void {}
    ellipse(): void {}
    rect(): void {}
    closePath(): void {}
    addPath(): void {}
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).Path2D = Path2DStub;
}
