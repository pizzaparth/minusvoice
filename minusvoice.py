"""minusvoice: mute one person's voice in a video."""

import argparse
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

__version__ = "0.1.0"

MODEL = "pyannote/speaker-diarization-community-1"


def run_ffmpeg(*args):
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", *map(str, args)]
    try:
        subprocess.run(cmd, check=True)
    except FileNotFoundError:
        sys.exit("error: ffmpeg not found. Install it and make sure it is on your PATH.")
    except subprocess.CalledProcessError:
        sys.exit("error: ffmpeg failed (see the message above).")


def extract_audio(video, wav):
    # first_pts=0 pads audio that starts late, so it stays in sync with the picture
    run_ffmpeg("-y", "-i", video, "-map", "0:a:0",
               "-af", "aresample=async=1:first_pts=0", wav)


def replace_audio(video, wav, output):
    run_ffmpeg("-n", "-i", video, "-i", wav, "-map", "0:v?", "-map", "1:a",
               "-c:v", "copy", output)


def diarize(audio, sr, num_speakers=None):
    """Return a list of (start, end, speaker) turns, in seconds."""
    token = os.environ.get("HF_TOKEN")
    if not token:
        sys.exit("error: set the HF_TOKEN environment variable (see the README).")

    # pyannote reports usage statistics unless told not to
    os.environ.setdefault("PYANNOTE_METRICS_ENABLED", "false")

    import torch
    from pyannote.audio import Pipeline

    pipeline = Pipeline.from_pretrained(MODEL, token=token)
    if pipeline is None:
        sys.exit(f"error: could not load {MODEL}. Have you accepted its terms?")
    if torch.cuda.is_available():
        pipeline.to(torch.device("cuda"))

    waveform = torch.from_numpy(audio.T.astype(np.float32))
    options = {"num_speakers": num_speakers} if num_speakers else {}
    result = pipeline({"waveform": waveform, "sample_rate": sr}, **options)
    return [(turn.start, turn.end, speaker)
            for turn, _, speaker in result.speaker_diarization.itertracks(yield_label=True)]


def mute(audio, sr, turns, target, fade=0.01):
    """Silence regions where only `target` speaks.

    Returns the new audio, the seconds muted, and the seconds left alone
    because someone else was speaking at the same time.
    """
    is_target = np.zeros(len(audio), dtype=bool)
    is_other = np.zeros(len(audio), dtype=bool)
    for start, end, speaker in turns:
        mask = is_target if speaker == target else is_other
        mask[int(start * sr):int(end * sr)] = True

    muted = is_target & ~is_other
    overlap = is_target & is_other

    # Smooth the on/off edges so they don't click
    n = max(1, int(fade * sr))
    padded = np.pad(np.where(muted, 0.0, 1.0), (n // 2, n - 1 - n // 2), mode="edge")
    total = np.cumsum(np.insert(padded, 0, 0.0))
    gain = (total[n:] - total[:-n]) / n

    return audio * gain[:, None], muted.sum() / sr, overlap.sum() / sr


def clock(seconds):
    minutes, seconds = divmod(seconds, 60)
    return f"{int(minutes)}:{seconds:04.1f}"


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
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    args = parser.parse_args(argv)

    if not args.video.is_file():
        sys.exit(f"error: no such file: {args.video}")
    output = args.output or args.video.with_name(f"{args.video.stem}.muted{args.video.suffix}")
    if args.speaker and output.exists():
        sys.exit(f"error: {output} already exists.")

    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "audio.wav"
        extract_audio(args.video, wav)
        audio, sr = sf.read(wav, always_2d=True)
        turns = diarize(audio, sr, args.num_speakers)

        if not turns:
            sys.exit("error: no speech found.")
        if not args.speaker:
            print_speakers(turns)
            return
        if args.speaker not in {s for _, _, s in turns}:
            print_speakers(turns)
            sys.exit(f"error: unknown speaker: {args.speaker}")

        clean, muted, overlap = mute(audio, sr, turns, args.speaker)
        sf.write(wav, clean, sr)
        replace_audio(args.video, wav, output)

    print(f"Wrote {output} ({muted:.1f} s muted)")
    if overlap:
        print(f"{args.speaker} is still audible for {overlap:.1f} s, while others are speaking.")


if __name__ == "__main__":
    main()
