"use client";

import { useSyncExternalStore } from "react";

// The mobile layout covers the projection room with a near-opaque frame, so
// the WebGL scene (and the three.js chunk behind it) is only worth loading on
// viewports wide enough to actually see it.
const SCENE_QUERY = "(min-width: 768px)";

function subscribe(callback: () => void): () => void {
  const query = window.matchMedia(SCENE_QUERY);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

function getSnapshot(): boolean {
  return window.matchMedia(SCENE_QUERY).matches;
}

function getServerSnapshot(): boolean {
  return false;
}

export function useSceneEnabled(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
