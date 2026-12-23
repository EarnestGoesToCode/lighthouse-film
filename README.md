# Lighthouse

*Film 01 · One continuous shot at dusk*

The camera skims the water toward a rocky headland. Windows light up one at a time. As the sky darkens, the beam sweeps back toward the camera.

<a href="https://github.com/EarnestGoesToCode/lighthouse-film/releases/download/v1.0.0/Lighthouse.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/preview.png">
    <img src="docs/preview.gif" width="544" alt="A lighthouse beam sweeps across the water beneath purple clouds.">
  </picture>
</a>

**[Download Lighthouse (MP4)](https://github.com/EarnestGoesToCode/lighthouse-film/releases/download/v1.0.0/Lighthouse.mp4)** · 30 seconds · 1280 × 720 · 30 fps · [Release notes](https://github.com/EarnestGoesToCode/lighthouse-film/releases/tag/v1.0.0)

## Who built it?

Lighthouse was our first test of a frontier AI model directing a film made with code. We started with **Fable** as director and finished with **Claude Opus in Claude Code**. The director split the [brief](BRIEF.md) into tasks, reviewed frames and asked for changes.

The two **local workers** were coding agents sharing one **Qwen 4** model on our computer through Ollama. They wrote the JavaScript and tests for effects like [the rotating beam](tickets/T-008-beam-glow.md). The renderer draws each frame from that code.

## How the light moves

The film is drawn in JavaScript, one frame at a time. [The camera path](src/timeline.js) determines which parts of the headland are visible. [The sea](src/sea.js) and [reflections](src/seaglint.js) share a changing sky. [The beam](src/beam.js) uses scene depth so the cliff and tower can block the light. [The final pass](src/scene.js) combines the layers in a 2D pixel buffer.

To inspect the sweep near the end, run `node render.js --frame 650`. The result is `out/frame-0650.png`. You can draw any of the 900 frames without rendering the earlier ones.

## Run it locally

From the repository root, use Node.js 22 or newer. The player and tests use only built-in modules. You can run both without installing npm packages or an AI model.

```sh
node tools/serve.js 8080
```

Open the [live player](http://127.0.0.1:8080/) to scrub through the scene. The browser draws frames on demand and may skip some to keep time. Use the MP4 for full-speed playback.

## Render the film

Run these in a second terminal. Install FFmpeg with the H.264 encoder `libx264` to join the frames into a movie.

```sh
./test.sh
node render.js --stills
node tools/contact-sheet.js
node render.js --all
node crew/stats.mjs --with-tests
```

The [dashboard](http://127.0.0.1:8080/dashboard.html) shows render progress, the contact sheet and the finished movie. The full render writes numbered PNGs and `out/film.mp4`. Save any previous export before rendering again.

The preview server listens only on this computer. It serves the player, dashboard, browser modules and the dashboard's four output files. It does not expose the rest of the checkout.

[Production tickets](tickets/) · [Next film · Night Train](https://github.com/EarnestGoesToCode/train-film) · [Start a film with the V2 template](https://github.com/EarnestGoesToCode/film-crew-template)
