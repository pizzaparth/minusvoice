"""These tests need ffmpeg, but not pyannote or a Hugging Face token."""

import subprocess

import numpy as np
import pytest
import soundfile as sf

import minusvoice

SR = 16000
TURNS = [(0.0, 1.0, "A"), (1.0, 2.0, "B"), (1.5, 2.5, "A")]


def level(audio, start, end):
    return np.abs(audio[int(start * SR):int(end * SR)]).mean()


def test_mutes_only_where_target_is_alone():
    clean, muted, overlap = minusvoice.mute(np.ones((3 * SR, 2)), SR, TURNS, "A")
    assert clean.shape == (3 * SR, 2)
    assert level(clean, 0.1, 0.9) == pytest.approx(0, abs=1e-9)    # A alone
    assert level(clean, 1.1, 1.4) == pytest.approx(1)              # B alone
    assert level(clean, 1.6, 1.9) == pytest.approx(1)              # overlap
    assert level(clean, 2.1, 2.4) == pytest.approx(0, abs=1e-9)    # A alone
    assert level(clean, 2.6, 2.9) == pytest.approx(1)              # nobody
    assert (muted, overlap) == (1.5, 0.5)


@pytest.fixture
def video(tmp_path):
    path = tmp_path / "in.mp4"
    subprocess.run(
        ["ffmpeg", "-loglevel", "error",
         "-f", "lavfi", "-i", "testsrc=duration=3:size=160x120:rate=10",
         "-f", "lavfi", "-i", f"sine=frequency=440:duration=3:sample_rate={SR}",
         "-c:a", "aac", str(path)],
        check=True,
    )
    return path


def test_end_to_end(video, tmp_path, monkeypatch):
    monkeypatch.setattr(minusvoice, "diarize", lambda *args: TURNS)
    minusvoice.main([str(video), "-s", "A"])

    wav = tmp_path / "out.wav"
    minusvoice.extract_audio(tmp_path / "in.muted.mp4", wav)
    audio, sr = sf.read(wav)
    assert sr == SR
    assert level(audio, 0.2, 0.8) < 0.01 * level(audio, 1.2, 1.8)

    streams = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "stream=codec_type",
         "-of", "csv=p=0", str(tmp_path / "in.muted.mp4")],
        check=True, capture_output=True, text=True,
    ).stdout.split()
    assert sorted(streams) == ["audio", "video"]


def test_lists_speakers(video, monkeypatch, capsys):
    monkeypatch.setattr(minusvoice, "diarize", lambda *args: TURNS)
    minusvoice.main([str(video)])
    out = capsys.readouterr().out
    assert "A " in out and "B " in out


def test_unknown_speaker(video, monkeypatch):
    monkeypatch.setattr(minusvoice, "diarize", lambda *args: TURNS)
    with pytest.raises(SystemExit, match="unknown speaker"):
        minusvoice.main([str(video), "-s", "Z"])


def test_never_overwrites(video):
    with pytest.raises(SystemExit, match="already exists"):
        minusvoice.main([str(video), "-s", "A", "-o", str(video)])
