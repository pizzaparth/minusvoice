# Contributing

Issues and pull requests are welcome. For a larger change, open an issue first so we can agree on the approach.

## The tool

You need Python 3.11+ and ffmpeg.

```bash
pip install -e ".[dev]"
pytest
```

The tests generate their own audio and video, and replace the speaker model with a stand-in. They don't need a token.

Please keep to these rules:

- The core stays in `minusvoice.py`, with few dependencies.
- The input file is never changed, and the video stream is copied without re-encoding.
- Audio is processed locally.
- New behaviour comes with a test.
- Never commit recordings of real people, or a token. Git ignores `samples/`, so keep your own test videos there.

## The landing page

The page in `site/` uses React and Three.js. You need Node.js 22 or newer.

```bash
cd site
npm ci
npm run dev
```

`npm run build` writes the finished page to `site/dist`. Fonts and scripts are served from the page itself, so please don't add trackers or outside requests.
