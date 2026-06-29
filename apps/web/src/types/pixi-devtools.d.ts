import type { Application, Container, Renderer } from 'pixi.js';

declare global {
  // Official/manual PixiJS DevTools hook.
  // Used by the PixiJS DevTools browser extension.
  // See official setup: window.__PIXI_DEVTOOLS__ = { app }
  // or initDevtools({ app }).
  var __PIXI_DEVTOOLS__: {
    app?: Application;
    stage?: Container;
    renderer?: Renderer;
  } | undefined;

  // Compatibility hooks for older Pixi inspector/devtools extensions.
  var __PIXI_APP__: Application | undefined;
  var __PIXI_STAGE__: Container | undefined;
  var __PIXI_RENDERER__: Renderer | undefined;
}

export {};