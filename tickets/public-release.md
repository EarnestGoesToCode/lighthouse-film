Status: done

# Lighthouse release preparation

## Goal
Give visitors a motion preview, a reduced-motion still and a direct download of the finished movie. Restrict the preview server to loopback and the assets the two pages need.

## Files this ticket may touch
- README.md
- docs/preview.gif
- docs/preview.png
- tools/serve.js
- test/preview-server.test.js

## Done when
The local links resolve, the README renders on GitHub and the full test suite passes. The preview is an excerpt from Lighthouse.mp4. The download targets v1.0.0. Verify the player, dashboard, MP4 byte ranges and private path restrictions on a live local server.

## Test
    ./test.sh
    node --test test/preview-server.test.js

## Notes from the director
The owner authorized direct release preparation. No production renderer changes.
