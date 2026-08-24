# Kinetic Clock

A cinematic scroll-driven product showcase built from a 240-frame watch image
sequence sampled down to 12 FPS for smoother playback. Scroll through the page
to move the watch frame by frame, or use the play, pause, restart, keyboard, and
progress controls.

## Run locally

```bash
pnpm install
PORT=5173 BASE_PATH=/ pnpm run dev
```

The image sequence lives in `public/frames`.