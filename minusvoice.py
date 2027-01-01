"""minusvoice: mute one person's voice in a video."""

import argparse
import contextlib
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

__version__ = "0.2.0"

MODEL = "pyannote/speaker-diarization-community-1"
MODEL_URL = f"https://huggingface.co/{MODEL}"
TOKEN_URL = "https://huggingface.co/settings/tokens"


def run(*cmd):
    """Run ffmpeg or ffprobe and return what it printed."""
    try:
        done = subprocess.run([str(c) for c in cmd], check=True, capture_output=True,
                              stdin=subprocess.DEVNULL, text=True, errors="replace")
    except FileNotFoundError:
        sys.exit(f"error: {cmd[0]} not found. Install ffmpeg and make sure it is on your PATH.")
    except subprocess.CalledProcessError as error:
        sys.exit(f"error: {cmd[0]} failed.\n{error.stderr.strip()}")
    return done.stdout


def count_audio_tracks(video):
    return len(run("ffprobe", "-v", "error", "-select_streams", "a",
                   "-show_entries", "stream=index", "-of", "csv=p=0", video).split())


def extract_audio(video, wav):
    # first_pts=0 pads audio that starts late, so it stays in sync with the picture.
    # Float samples keep peaks that lossy codecs push past full scale.
    run("ffmpeg", "-v", "error", "-y", "-i", video, "-map", "0:a:0",
        "-af", "aresample=async=1:first_pts=0", "-c:a", "pcm_f32le", wav)


def replace_audio(video, wav, output):
    """Write `output` with the picture from `video` and the sound from `wav`."""
    # Write next to the output, then rename, so a failed run never leaves half a file
    partial = output.with_name(f".{output.stem}.partial{output.suffix}")
    try:
        run("ffmpeg", "-v", "error", "-y", "-i", video, "-i", wav, "-map", "0:v?", "-map", "1:a",
            "-c:v", "copy", "-b:a", "256k", partial)
        if output.exists():
            sys.exit(f"error: {output} already exists.")
        partial.rename(output)
    finally:
        partial.unlink(missing_ok=True)


def load_pipeline():
    # pyannote reports usage statistics unless told not to
    os.environ.setdefault("PYANNOTE_METRICS_ENABLED", "false")

    from huggingface_hub import errors, get_token

    token = get_token()  # HF_TOKEN, or the login saved by `hf auth login`
    if not token:
        sys.exit("error: no Hugging Face token found.\n"
                 f"Create one at {TOKEN_URL}, then set HF_TOKEN or run `hf auth login`.")

    from pyannote.audio import Pipeline

    try:
        with contextlib.redirect_stdout(None):  # pyannote prints its own advice
            pipeline = Pipeline.from_pretrained(MODEL, token=token)
    except errors.HfHubHTTPError as error:
        status = error.response.status_code
        if status == 401:
            sys.exit(f"error: Hugging Face rejected your token. Check it at {TOKEN_URL}.")
        if status == 403:
            sys.exit("error: your Hugging Face account can't use the speaker model yet.\n"
                     f"Accept its terms at {MODEL_URL}.\n"
                     "If you already have, your token may lack access to gated repositories.")
        sys.exit(f"error: could not download the speaker model (HTTP {status}). Try again later.")
    except (errors.LocalEntryNotFoundError, errors.OfflineModeIsEnabled):
        sys.exit("error: could not reach Hugging Face to download the speaker model.")
    if pipeline is None:
        sys.exit(f"error: could not load {MODEL}.")
    return pipeline


def diarize(audio, sr, num_speakers=None):
    """Return a list of (start, end, speaker) turns, in seconds."""
    pipeline = load_pipeline()
    print("Finding speakers. This can take a while.", file=sys.stderr)

    import torch

    if torch.cuda.is_available():
        pipeline.to(torch.device("cuda"))

    waveform = torch.from_numpy(audio.T.astype(np.float32))
    options = {"num_speakers": num_speakers} if num_speakers else {}
    # On Apple silicon, torch's oneDNN backend can fail with "could not create a primitive"
    with torch.backends.mkldnn.flags(enabled=sys.platform != "darwin"):
        result = pipeline({"waveform": waveform, "sample_rate": sr}, **options)
    return [(turn.start, turn.end, speaker)
            for turn, _, speaker in result.speaker_diarization.itertracks(yield_label=True)]


def mask_of(turns, length, sr, margin=0.0):
    """Mark the samples that fall inside any of `turns`."""
    mask = np.zeros(length, dtype=bool)
    for start, end, _ in turns:
        mask[max(0, int((start - margin) * sr)):max(0, int((end + margin) * sr))] = True
    return mask


def room_tone(audio, sr, turns, seed=0):
    """Make background sound to put in the gaps, or return None if there is no example of it.

    Takes short frames from the quieter moments when nobody speaks, and overlaps them in
    random order with their phases scrambled. That keeps the colour, level and stereo
    image of the room, without an audible loop or any recognisable sound.
    """
    size = 2 * max(1, int(0.04 * sr))
    hop = size // 2
    silent = ~mask_of(turns, len(audio), sr, margin=0.15)
    starts = [i for i in range(0, len(audio) - size + 1, hop) if silent[i:i + size].all()]
    levels = np.array([np.sqrt(np.mean(audio[i:i + size] ** 2)) for i in starts])
    if len(starts) < 5 or np.median(levels) == 0:
        return None
    quiet = [i for i, level in zip(starts, levels) if 0 < level <= np.median(levels)]

    rng = np.random.default_rng(seed)
    window = np.sin(np.pi * (np.arange(size) + 0.5) / size)[:, None]  # squares sum to 1
    tone = np.zeros((len(audio) + 2 * size, audio.shape[1]), dtype=np.float32)
    for at in range(0, len(audio) + hop, hop):
        i = rng.choice(quiet)
        spectrum = np.fft.rfft(audio[i:i + size] * window, axis=0)
        # One set of phases for all channels, so their relationship survives
        spectrum *= np.exp(2j * np.pi * rng.random((len(spectrum), 1)))
        # Scrambling spreads the windowed frame evenly, halving its power: sqrt(2) restores it
        tone[at:at + size] += np.sqrt(2) * window * np.fft.irfft(spectrum, size, axis=0)
    return tone[hop:hop + len(audio)]


def mute(audio, sr, turns, target, fill=None, fade=0.01):
    """Silence regions where only `target` speaks, or replace them with `fill`.

    Returns the new audio, the seconds muted, and the seconds left alone
    because someone else was speaking at the same time.
    """
    is_target = mask_of([t for t in turns if t[2] == target], len(audio), sr)
    is_other = mask_of([t for t in turns if t[2] != target], len(audio), sr)
    muted = is_target & ~is_other
    overlap = is_target & is_other

    # Smooth the on/off edges so they don't click. Away from them, gain is exactly 0 or 1.
    n = max(1, int(fade * sr))
    padded = np.pad(np.where(muted, 0.0, 1.0), (n // 2, n - 1 - n // 2), mode="edge")
    total = np.cumsum(np.insert(padded, 0, 0.0))
    gain = ((total[n:] - total[:-n]) / n)[:, None]

    clean = audio * gain
    if fill is not None:
        clean += fill * (1 - gain)
    return clean.astype(audio.dtype), muted.sum() / sr, overlap.sum() / sr


def clock(seconds):
    tenths = round(seconds * 10)
    return f"{tenths // 600}:{tenths % 600 / 10:04.1f}"


def print_speakers(turns):
    """Show each speaker's total time and longest turn, so you can tell who is who."""
    for speaker in sorted({s for _, _, s in turns}):
        own = [(start, end) for start, end, s in turns if s == speaker]
        total = sum(end - start for start, end in own)
        start, end = max(own, key=lambda t: t[1] - t[0])
        print(f"{speaker}  {total:7.1f} s total   listen at {clock(start)} - {clock(end)}")


def main(argv=None):
    parser = argparse.ArgumentParser(prog="minusvoice", description=__doc__)
    parser.add_argument("video", type=Path, help="input video")
    parser.add_argument("-s", "--speaker", help="speaker to mute; leave out to list speakers")
    parser.add_argument("-o", "--output", type=Path, help="output file (default: <name>.muted.<ext>)")
    parser.add_argument("-n", "--num-speakers", type=int, help="number of speakers, if you know it")
    parser.add_argument("--silence", action="store_true",
                        help="leave the gaps silent instead of filling them with room tone")
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    args = parser.parse_args(argv)

    if not args.video.is_file():
        sys.exit(f"error: no such file: {args.video}")
    if args.num_speakers is not None and args.num_speakers < 1:
        sys.exit("error: --num-speakers must be at least 1.")
    output = args.output or args.video.with_name(f"{args.video.stem}.muted{args.video.suffix}")
    if args.speaker and output.exists():
        sys.exit(f"error: {output} already exists.")
    if args.speaker and not output.parent.is_dir():
        sys.exit(f"error: no such folder: {output.parent}")

    tracks = count_audio_tracks(args.video)
    if not tracks:
        sys.exit(f"error: {args.video} has no audio track.")

    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "audio.wav"
        extract_audio(args.video, wav)
        audio, sr = sf.read(wav, always_2d=True, dtype="float32")
        turns = diarize(audio, sr, args.num_speakers)

        if not turns:
            sys.exit("error: no speech found.")
        if not args.speaker:
            print_speakers(turns)
            return
        if args.speaker not in {s for _, _, s in turns}:
            print_speakers(turns)
            sys.exit(f"error: unknown speaker: {args.speaker}")

        fill = None if args.silence else room_tone(audio, sr, turns)
        clean, muted, overlap = mute(audio, sr, turns, args.speaker, fill)
        sf.write(wav, clean, sr, subtype="FLOAT")
        replace_audio(args.video, wav, output)

    print(f"Wrote {output} ({muted:.1f} s muted)")
    if overlap:
        print(f"{args.speaker} is still audible for {overlap:.1f} s, while others are speaking.")
    if fill is None and not args.silence:
        print("The gaps are silent: no pause was long enough to copy room tone from.")
    if tracks > 1:
        print(f"Kept only the first of {tracks} audio tracks. The others may contain the voice.")


if __name__ == "__main__":
    main()
