`plyr.svg` is the control sprite from Plyr 3.8.5, distributed under Plyr's MIT
license (included with the `plyr` dependency). Keep it aligned with that version.

`player-placeholder.mp4` is a copy of the repository's synthetic codec fixture
(`test/fixtures/codec-smoke.mp4`). Plyr uses it to cancel old media requests when
switching sources; it is never played as application content.

Both assets are bundled locally so player initialization needs no CDN requests.
