# minusvoice

Mute one person's voice in a video.

minusvoice uses [pyannote](https://github.com/pyannote/pyannote-audio) to work out who speaks when, then mutes the person you pick and fills the gaps with room tone. The video stream is copied without re-encoding, and your audio is processed on your own machine. pyannote's usage statistics are turned off by default.

**It works best when people take turns.** Where the person talks over someone else, minusvoice leaves the audio alone and tells you how many seconds are affected.

## Install

You need Python 3.11+ and [ffmpeg](https://ffmpeg.org/download.html).

```bash
pip install git+https://github.com/pizzaparth/minusvoice
```

The speaker model is free but needs a Hugging Face account:

1. Accept the terms on the [model page](https://huggingface.co/pyannote/speaker-diarization-community-1).
2. Create an [access token](https://huggingface.co/settings/tokens).
3. Run `hf auth login` and paste the token, or set it as `HF_TOKEN`.

The model is downloaded on the first run.

## Use

List the speakers:

```bash
minusvoice interview.mp4
```

```text
SPEAKER_00     84.2 s total   listen at 0:12.4 - 0:31.0
SPEAKER_01     51.7 s total   listen at 1:05.2 - 1:19.8
```

The total includes the time when others speak too. Play the video at those times to hear who is who, then mute one:

```bash
minusvoice interview.mp4 --speaker SPEAKER_01
```

```text
Wrote interview.muted.mp4 (48.6 s muted)
SPEAKER_01 is still audible for 3.1 s, while others are speaking.
```

Your original is never changed, and an existing output file is never overwritten.

| Option | Meaning |
|---|---|
| `-s`, `--speaker` | Speaker to mute. Leave it out to list speakers. |
| `-o`, `--output` | Output file |
| `-n`, `--num-speakers` | Number of speakers, if you know it. This can improve accuracy. |
| `--silence` | Leave the gaps silent instead of filling them with room tone. |
| `--version` | Show the version. |

If you use `-n`, pass the same value both times, because the labels can change. An NVIDIA GPU is used if one is available.

## Limitations

- Overlapping speech is not removed.
- Music and background sound are muted along with the voice. Room tone hides the gaps in a quiet recording, but it can't replace music.
- Room tone is made from pauses in the recording. If there are none, the gaps are silent, and minusvoice tells you.
- The sound is encoded again, because muting changes it. The picture is not.
- Only the first audio track is kept. Subtitles are not copied.
- If the model mixes up two speakers, the wrong words get muted. Check the result before you share it.

## Roadmap

- [x] Fill muted gaps with room tone
- [ ] Remove the voice from overlapping speech with target speaker extraction
- [ ] Keep background music while muting

[docs/guide.md](docs/guide.md) explains the ML behind these.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Responsible use

Only edit recordings you have the right to edit, and say so when a cut could change what viewers think was said.

## License

[MIT](LICENSE). The pyannote model has its own license.
