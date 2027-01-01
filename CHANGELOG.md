# Changelog

## 0.2.0 (unreleased)

### Added

- Muted gaps are filled with room tone made from the recording. Use `--silence` for silent gaps.
- `--version`.
- A token saved by `hf auth login` works as well as `HF_TOKEN`.
- Clear errors for a missing or rejected token, unaccepted model terms, no connection, no audio track and no speech.
- A warning when the video has more than one audio track, because only the first is kept.
- A landing page, and automatic tests on GitHub.

### Fixed

- Finding speakers no longer fails on Apple silicon with "could not create a primitive".
- A failed run no longer leaves a partial output file.
- Audio that starts later than the picture stays in sync.
- Audio is encoded at 256 kb/s instead of ffmpeg's lower default.

## 0.1.0

- List the speakers in a video, and mute one of them.
