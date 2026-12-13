# Engineering notes

[Play Astra Highway](https://kelvinn212.github.io/astra-highway/) or [start a local build](../README.md#run-locally).

## Simulation and scene

The car starts in third gear at 115 km/h. The simulation clock and audio wait for the first driving input. Braking takes priority over acceleration, and losing window focus pauses the game. The highway runs straight through a fictional city. The signs mark scenery as it passes, with no exits or finish line.

- [`src/drive.ts`](../src/drive.ts) runs deterministic 120 Hz physics and collision checks. It staggers lane planning across ticks and reuses 48 simulation vehicles and 48 interpolation records. Positions stay relative to the player's progress.
- [`src/main.ts`](../src/main.ts) handles input, interpolation, camera damping, adaptive graphics and teardown. It precompiles the scene and waits for first-frame uploads before starting the driving clock. Long stalls are capped at 100 ms of catch-up per frame. Reduced motion suppresses collision shake, camera roll and speed-dependent field-of-view changes.
- [`src/hero.ts`](../src/hero.ts) loads the meshopt-compressed car. [`src/traffic.ts`](../src/traffic.ts) batches four vehicle shapes and 24 finishes with instancing, per-car frustum checks, animated wheels and brake lights.
- [`src/world.ts`](../src/world.ts) shades the asphalt and sky. [`src/street.ts`](../src/street.ts) updates a bounded set of 36 m sections with towers, merged barriers, overpasses and signs. [`src/palms.ts`](../src/palms.ts) updates tree instances every 22 m. The city uses repeatable section seeds.
- [`src/hud.ts`](../src/hud.ts) updates changed HUD values at roughly 30 Hz without a component render loop. [`src/audio.ts`](../src/audio.ts) synthesizes engine pulses, intake, road noise, braking, stereo passes, impacts and near-miss feedback with reusable Web Audio nodes.

## Rendering and performance

Auto selects an initial level using CPU concurrency and WebGL capabilities. During play it samples frame intervals in 1.2-second windows. A sustained drop below 49 FPS, or a window under 35 FPS, lowers detail. Seven consecutive windows above 57 FPS allow a step back up. The cooldown between changes limits oscillation. Choosing a manual preset holds that level. The controls, player model, simulation cadence and traffic population are identical at every level.

| Preset | Pixel budget | Maximum pixel ratio | Traffic draw distance | Default shadows |
| --- | ---: | ---: | ---: | --- |
| Low | 0.94 MP | 0.82 | 166 m | Contact |
| Medium | 1.58 MP | 1.04 | 234 m | Soft |
| High | 2.58 MP | 1.42 | 302 m | Detailed |
| Ultra | 4.40 MP | 2.00 | 370 m | Detailed |

The canvas respects both the device pixel ratio and the pixel budget. Auto can scale Low down to 70% of its normal width and height. Distant cars and palms switch to simpler meshes. Low also drops lamp halos and extra reflected lighting. Shadow options use contact textures and analytic pavement shading. The game saves graphics, shadow and volume preferences in local storage. Enabling Performance display shows resolution, quality, sampled FPS, frame time, draw calls and texture count.

## Reproduce the checks

```sh
npm test
npm run test:browser
npm run benchmark
```

The first command runs the simulation suite, including ten minutes of simulated driving. The other commands build and launch headless Chrome on a temporary local port. They use Playwright's Chromium or installed Chrome. Install the test browser with `npx playwright install chromium` if needed, or set `CHROME_PATH` to an executable. The test scripts use `?diagnostics` to expose runtime counters only on request.

The browser suite exercises keys, simultaneous touch input, camera movement, traffic, near misses, collisions, settings, pause, restart and automatic quality changes. Only the adaptive-quality test substitutes timestamps to simulate a slow display and recovery. It saves screenshots in `.qa/`.

The benchmark drives the production scene with alternating steering targets at 1440 × 900 for 90 seconds by default. Set `DURATION` in seconds to change the length. For example, run `DURATION=180 npm run benchmark` on macOS or Linux. It reports actual animation frame intervals, draw calls, triangle counts, memory ranges and cleanup. Memory is an estimate of WebGL buffer and texture payloads. Driver overhead, framebuffers, shaders and the browser compositor are excluded.

## Assets

`npm run assets` rebuilds `public/hero.glb` with glTF Transform and meshoptimizer and bakes `public/sky.ktx2` and `public/asphalt.ktx2` with Sharp and Basis Universal. Generators are in [`tools/hero.mjs`](../tools/hero.mjs) and [`tools/surfaces.mjs`](../tools/surfaces.mjs). The game uses original geometry, generated textures and synthesized sound. The project bundles Three.js, its decoders and the Barlow and Barlow Condensed typefaces. See [the license directory](../public/licenses) for third-party notices.

## Recorded verification

The final production run in headless Chrome for Testing 159 on an Apple M4 Pro used Auto at 1440 × 900, moving from High to Ultra after 8.45 seconds. Over 180 seconds and 6.50 km, the measured average was 60 FPS. Frame intervals averaged 16.67 ms with a 16.8 ms 99th percentile. Draw calls varied between 26 and 30. The 31 geometries, eight textures and approximately 20.51 MiB of tracked buffer and texture payload stayed constant. No frame interval exceeded 25 ms. The first and last ten seconds each averaged 60 FPS.

An earlier 90-second run recorded a single 516.7 ms outlier. It did not recur in the longer run after adding a GPU readiness check before the driving clock starts. The exact cause of that outlier is unconfirmed. The system Chrome 158 build exited early in headless runs, including a blank-page check. Chrome for Testing completed the extended tests. See [the final data](../verification/benchmark.json) and [the earlier run](../verification/initial-run.json). Results are specific to this setup.

## Deployment

[GitHub Actions](../.github/workflows/pages.yml) runs the simulation suite and builds the game for pull requests and pushes to `main`. After a successful build on `main`, it publishes the contents of `dist/` and the MIT license to GitHub Pages. To deploy a fork, select **GitHub Actions** as the Pages source in the repository settings and update the public URLs.

For a local production preview, run `npm run build` followed by `npm run preview`. Vite emits relative URLs so the game can run from a subdirectory. Serve the build over HTTP or HTTPS so the browser can load the model, textures and WebAssembly decoders.
