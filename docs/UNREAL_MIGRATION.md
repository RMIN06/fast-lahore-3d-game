# Unreal Engine migration plan

The finished game must be free for fellow FAST students to play, with a project spending limit of **$0**. Use the existing development machine, free tooling, and original or appropriately licensed assets. Paid assets, hardware purchases, subscriptions, and paid hosting are outside the plan. Review the applicable [Unreal license](https://www.unrealengine.com/license) and [asset records](ASSET_LICENSES.md) before distribution.

## Browser delivery

The owner confirmed that the game must open directly in a desktop browser. The [PRD](PRD.md) requires static hosting and no backend. The existing Three.js build remains the release baseline while we evaluate Epic's [experimental Unreal WebAssembly target](https://dev.epicgames.com/documentation/unreal-engine/packaging-your-project-for-webassembly). A Windows download and hosted Pixel Streaming are outside this milestone. Adopting WebGPU for production would require approval to change the current WebGL2 requirement.

The owner confirmed that Epic Games Launcher is installed. Verify a WebAssembly-capable Unreal Editor and the matching Emscripten SDK. Package an unmodified sample for WebAssembly and serve it locally via static files before building the campus route. Record the exact engine and SDK versions, GPU, RAM, free space, and driver. Check for browser startup and keyboard/mouse input, including any required static host headers. If the sample cannot start reliably, record the blocker before proceeding with campus work.

The installed Launcher build is Unreal Engine 5.9.0, changelist 60738873. It includes the Wasm target and prebuilt Wasm Shipping binaries. Its local SDK manifest pins Emscripten to 6.0.10. Students will open the published game in their browser without an Epic account.

The isolated [BrowserSmoke sample](../unreal/BrowserSmoke/BrowserSmoke.uproject) uses an installed engine map. It checks package startup without requiring the optional template packs or any campus assets. It is separate from the Gate-5 route and its gameplay acceptance checks.

On the test laptop, Unreal Turnkey reported `Wasm: Status=Valid` with SDK `6.0.10`. The SDK lives in the ignored `node_modules/.emsdk` folder. Point `WASM_EMSDK_ROOT` at that folder for the build session. This setup uses the locally installed compiler without changing the Windows user PATH.

### BrowserSmoke results

Unreal packaged a Wasm Shipping archive in `unreal/BrowserSmoke/Saved/BrowserPackage/Wasm`. Epic's stage checker passed with one warning about a stock font source path. The machine used a Core i7-10510U, 16 GB RAM, Intel UHD Graphics (driver 31.0.101.2140), and a Quadro P520 (driver 32.0.15.7371). A separate Chrome WebGPU probe used the Intel adapter.

| Browser | Cold `READY` at 50 Mbps | Estimated transfer by `READY` | Total during smoke test |
| --- | ---: | ---: | ---: |
| Chrome 158.0.8127.38 | 20.17 s to `READY` | 44.46 MB | 73.17 MB |
| Edge 158.0.4370.61 | 20.78 s to `READY` | 46.03 MB | 74.74 MB |
| Playwright Firefox 157.0 | 20.86 s to `READY` | 47.61 MB | 76.32 MB |

Each run started in a fresh browser context on the engine's loopback server with its `50mbit` profile. The estimates count responses completed by the `READY` timestamp and omit bytes still in flight. Chrome and Edge acquired canvas pointer lock. The first Firefox click attempt timed out in Playwright, but a separate unthrottled retry accepted Enter to dismiss the start screen and acquired pointer lock. The scene changed during idle, so the image comparisons could not establish keyboard or mouse movement. These runs did not measure time to playable input or campus FPS. The Firefox run used Playwright's build, so a retail Firefox check remains open.

The project passed the packaging check. The stock sample exceeded the initial transfer and startup budgets before adding campus content. The Quality Assurer recommended holding the Gate-5 port and keeping the Three.js release baseline. A later Unreal candidate needs a smaller startup payload and another measured browser run before the migration can proceed.

## First technical milestone — Gate-5 route

After the browser sample passes, create an isolated Unreal project under `unreal/`. Build one short walk from Gate-5 through an entrance to a labeled ground-floor room. Choose the destination from the existing data and document any uncertainty. Keep [campus.json](../data/campus.json), [tasks.json](../data/tasks.json), and the existing campus schema authoritative. Convert coordinates at the importer boundary from meters and Y-up to Unreal centimeters and Z-up. Preserve the origin, orientation, IDs, and confidence flags. Keep private references out of the project and package.

The milestone passes when:

- Automated checks verify scale, axes, origin, heading, polygon winding, and preservation of IDs and confidence. Invalid input identifies the offending field or source path.
- The packaged game launches from a static local server in current desktop Chrome, Edge, and Firefox. A player can walk the route with keyboard and mouse, switch cameras, read the room label, and see placeholders in the confidence view. Walls block the player and the intended entrance remains traversable.
- A repeatable playtest records browser versions, hardware, settings, frame times, FPS, and draw calls outdoors and inside. The targets are 60 FPS on medium and 30 FPS on low at 1080p, under 15 seconds to first playable at 50 Mbps on a cold load, under 40 MB for the initial download, and under 300 MB total streamed. Record actual transfer sizes and any missed target before the release recommendation.
- The package can be built and played with zero project spending. Asset provenance is recorded and publication permissions remain tracked in [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md).

Stop after this milestone for a decision on full migration. NPCs, saves, tasks, mini-games, the rest of the campus, and public distribution come after that decision.

## CampusMVP

Open [CampusMVP.uproject](../unreal/CampusMVP/CampusMVP.uproject) with Unreal Engine 5.9. The editor-generated level is `/Game/Maps/Gate5MVP`. The route starts inside Gate-5. Follow the markers to Block B, enter ENG LAB-1, and press **E** at the check-in marker. **WASD** moves, the mouse looks, **Shift** sprints, **Space** jumps, and **V** switches camera. **C** levels the view, the left and right arrows turn, and **F3** displays position and facing for testing. Reloading starts another walk.

The map generator reads the existing georeferenced site plan. It projects the provisional Block B door onto the traced wall and uses the student map's ENG LAB-1 identifier. The room layout, gate structure and connecting trail are flagged as placeholders. The [official Lahore campus site](https://lhr.nu.edu.pk/) identifies the location in Faisal Town. The [Department of Civil Engineering](https://lhr.nu.edu.pk/cv/) and [BS Civil Engineering catalog](https://www.nu.edu.pk/Program/BS%28CV%29) confirm the department and the course names on the notice inside. The notice does not assign a course to this room or to a particular time.
