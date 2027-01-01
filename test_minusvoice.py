"""These tests need ffmpeg, but not pyannote or a Hugging Face token."""

import contextlib
import hashlib
import os
import subprocess
import sys
from types import ModuleType, SimpleNamespace

import numpy as np
import pytest
import soundfile as sf

import minusvoice

SR = 16000
TURNS = [(0.0, 1.0, "A"), (1.0, 2.0, "B"), (1.5, 2.5, "A")]


def level(audio, start, end):
    return np.sqrt(np.mean(audio[int(start * SR):int(end * SR)] ** 2))


def noise(seconds, channels=1, rms=0.05, seed=1):
    shape = (int(seconds * SR), channels)
    return (np.random.default_rng(seed).normal(size=shape) * rms).astype("float32")


def stream_types(path):
    return sorted(subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", str(path)],
        check=True, capture_output=True, text=True,
    ).stdout.split())


def picture_hash(path):
    return subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-map", "0:v", "-c", "copy", "-f", "md5", "-"],
        check=True, capture_output=True, text=True,
    ).stdout


def make_video(path, *audio_options):
    subprocess.run(
        ["ffmpeg", "-loglevel", "error",
         "-f", "lavfi", "-i", "testsrc=duration=3:size=160x120:rate=10",
         *audio_options, str(path)],
        check=True,
    )
    return path


SINE = ["-f", "lavfi", "-i", f"sine=frequency=440:duration=3:sample_rate={SR}", "-c:a", "aac"]


@pytest.fixture
def video(tmp_path):
    return make_video(tmp_path / "in.mp4", *SINE)


@pytest.fixture
def turns(monkeypatch):
    monkeypatch.setattr(minusvoice, "diarize", lambda *args: TURNS)


# Muting

def test_mutes_only_where_target_is_alone():
    clean, muted, overlap = minusvoice.mute(np.ones((3 * SR, 2)), SR, TURNS, "A")
    assert clean.shape == (3 * SR, 2)
    assert level(clean, 0.1, 0.9) == 0                # A alone
    assert level(clean, 1.1, 1.4) == 1                # B alone
    assert level(clean, 1.6, 1.9) == 1                # overlap
    assert level(clean, 2.1, 2.4) == 0                # A alone
    assert level(clean, 2.6, 2.9) == 1                # nobody
    assert (muted, overlap) == (1.5, 0.5)


def test_everything_outside_the_fades_is_bit_identical():
    audio = noise(3, channels=2)
    fill = noise(3, channels=2, seed=2)
    clean, _, _ = minusvoice.mute(audio, SR, TURNS, "A", fill)
    assert clean.dtype == audio.dtype
    edge = int(0.01 * SR)
    for start, end in [(1.0, 2.0), (2.5, 3.0)]:
        part = slice(int(start * SR) + edge, int(end * SR) - edge)
        assert np.array_equal(clean[part], audio[part])


def test_edges_do_not_click():
    clean, _, _ = minusvoice.mute(np.ones((3 * SR, 1)), SR, TURNS, "A")
    assert np.abs(np.diff(clean[:, 0])).max() < 0.01


def test_turns_past_the_end_are_clipped():
    clean, muted, _ = minusvoice.mute(np.ones((SR, 1)), SR, [(0.5, 9.0, "A")], "A")
    assert len(clean) == SR and muted == 0.5


# Room tone

def test_room_tone_matches_level_and_stereo_image():
    audio = np.hstack([noise(6), noise(6) * 0.5])
    audio[2 * SR:4 * SR] += 0.5
    tone = minusvoice.room_tone(audio, SR, [(2.0, 4.0, "A")])
    assert tone.shape == audio.shape
    assert level(tone[:, 0], 0, 6) == pytest.approx(0.05, rel=0.1)
    assert level(tone[:, 1], 0, 6) == pytest.approx(0.025, rel=0.1)
    assert np.corrcoef(tone.T)[0, 1] > 0.99
    # Steady all the way through, including the first and last moments
    assert level(tone[:, 0], 0, 0.1) == pytest.approx(0.05, rel=0.3)
    assert level(tone[:, 0], 5.9, 6) == pytest.approx(0.05, rel=0.3)


def test_room_tone_needs_a_pause():
    audio = noise(3)
    assert minusvoice.room_tone(audio, SR, [(0.0, 2.9, "A")]) is None
    assert minusvoice.room_tone(np.zeros_like(audio), SR, [(0.0, 1.0, "A")]) is None


def test_room_tone_does_not_contain_speech():
    audio = noise(6, rms=0.001)
    t = np.arange(2 * SR) / SR
    audio[2 * SR:4 * SR, 0] += np.sin(2 * np.pi * 440 * t).astype("float32")
    tone = minusvoice.room_tone(audio, SR, [(2.0, 4.0, "A")])
    assert np.abs(tone).max() < 0.01


# The command

def test_end_to_end(video, tmp_path, turns):
    before = hashlib.md5(video.read_bytes()).hexdigest()
    minusvoice.main([str(video), "-s", "A", "--silence"])
    output = tmp_path / "in.muted.mp4"

    wav = tmp_path / "out.wav"
    minusvoice.extract_audio(output, wav)
    audio, sr = sf.read(wav)
    assert sr == SR
    assert level(audio, 0.2, 0.8) < 0.01 * level(audio, 1.2, 1.8)

    assert stream_types(output) == ["audio", "video"]
    assert picture_hash(output) == picture_hash(video)
    assert hashlib.md5(video.read_bytes()).hexdigest() == before
    assert sorted(p.name for p in tmp_path.iterdir()) == ["in.mp4", "in.muted.mp4", "out.wav"]


def test_sound_stays_in_sync(video, tmp_path, turns):
    minusvoice.main([str(video), "-s", "A", "--silence"])
    tracks = []
    for name in ("in.mp4", "in.muted.mp4"):
        minusvoice.extract_audio(tmp_path / name, tmp_path / "a.wav")
        tracks.append(sf.read(tmp_path / "a.wav")[0][int(1.1 * SR):int(1.4 * SR)])
    # One cycle of a 440 Hz tone is 36 samples, so search less than half of that
    scores = {d: np.dot(tracks[0][20:-20], np.roll(tracks[1], d)[20:-20]) for d in range(-17, 18)}
    assert abs(max(scores, key=scores.get)) <= 1


def test_audio_that_starts_late_stays_late(tmp_path):
    path = make_video(tmp_path / "late.mkv", "-itsoffset", "1", "-f", "lavfi", "-i",
                      f"sine=frequency=440:duration=1:sample_rate={SR}", "-c:a", "pcm_s16le")
    minusvoice.extract_audio(path, tmp_path / "a.wav")
    audio, _ = sf.read(tmp_path / "a.wav")
    assert level(audio, 0, 0.95) == 0
    assert level(audio, 1.05, 1.9) > 0.01


def test_gaps_are_filled_unless_silence_is_asked_for(video, tmp_path, turns):
    levels = {}
    for name, options in (("filled", []), ("silent", ["--silence"])):
        out = tmp_path / f"{name}.mp4"
        minusvoice.main([str(video), "-s", "A", "-o", str(out), *options])
        minusvoice.extract_audio(out, tmp_path / "a.wav")
        levels[name] = level(sf.read(tmp_path / "a.wav")[0], 0.2, 0.8)
    assert levels["filled"] > 0.01
    assert levels["silent"] < 0.0001


def test_says_when_gaps_are_silent(video, monkeypatch, capsys):
    monkeypatch.setattr(minusvoice, "diarize", lambda *args: [(0.0, 3.0, "A")])
    minusvoice.main([str(video), "-s", "A"])
    assert "gaps are silent" in capsys.readouterr().out


def test_lists_speakers(video, turns, capsys):
    minusvoice.main([str(video)])
    out = capsys.readouterr().out
    assert "A " in out and "B " in out


def test_warns_about_other_audio_tracks(tmp_path, turns, capsys):
    path = make_video(tmp_path / "two.mp4", *SINE, "-map", "0:v", "-map", "1:a", "-map", "1:a")
    minusvoice.main([str(path), "-s", "A"])
    assert "first of 2 audio tracks" in capsys.readouterr().out
    assert stream_types(tmp_path / "two.muted.mp4") == ["audio", "video"]


def test_clock():
    assert minusvoice.clock(0) == "0:00.0"
    assert minusvoice.clock(59.96) == "1:00.0"
    assert minusvoice.clock(75.5) == "1:15.5"


# Errors

def test_unknown_speaker(video, turns):
    with pytest.raises(SystemExit, match="unknown speaker"):
        minusvoice.main([str(video), "-s", "Z"])


def test_never_overwrites(video):
    with pytest.raises(SystemExit, match="already exists"):
        minusvoice.main([str(video), "-s", "A", "-o", str(video)])


def test_no_audio_track(tmp_path):
    path = make_video(tmp_path / "quiet.mp4")
    with pytest.raises(SystemExit, match="no audio track"):
        minusvoice.main([str(path)])


def test_no_speech(video, monkeypatch):
    monkeypatch.setattr(minusvoice, "diarize", lambda *args: [])
    with pytest.raises(SystemExit, match="no speech found"):
        minusvoice.main([str(video)])


def test_missing_file_and_folder(video, tmp_path):
    with pytest.raises(SystemExit, match="no such file"):
        minusvoice.main([str(tmp_path / "nope.mp4")])
    with pytest.raises(SystemExit, match="no such folder"):
        minusvoice.main([str(video), "-s", "A", "-o", str(tmp_path / "nope" / "out.mp4")])


def test_not_a_video(tmp_path):
    path = tmp_path / "notes.mp4"
    path.write_text("hello")
    with pytest.raises(SystemExit, match="ffprobe failed"):
        minusvoice.main([str(path)])


def test_missing_ffmpeg(video, monkeypatch):
    monkeypatch.setenv("PATH", "")
    with pytest.raises(SystemExit, match="Install ffmpeg"):
        minusvoice.main([str(video)])


def test_failed_write_leaves_nothing_behind(video, tmp_path, turns):
    with pytest.raises(SystemExit, match="ffmpeg failed"):
        minusvoice.main([str(video), "-s", "A", "-o", str(tmp_path / "out.nonsense")])
    assert [p.name for p in tmp_path.iterdir()] == ["in.mp4"]


# Loading the model, with stand-ins for huggingface_hub and pyannote

class HfHubHTTPError(Exception):
    def __init__(self, status):
        self.response = SimpleNamespace(status_code=status)


class LocalEntryNotFoundError(Exception):
    pass


class OfflineModeIsEnabled(Exception):
    pass


@pytest.fixture
def hub(monkeypatch):
    """Install fake modules. Set `token` and `result` to choose what they do."""
    state = SimpleNamespace(token="hf_fake", result=None)

    def from_pretrained(model, token):
        print("pyannote's own advice")
        if isinstance(state.result, Exception):
            raise state.result
        return state.result

    fakes = {
        "huggingface_hub": {
            "get_token": lambda: state.token,
            "errors": SimpleNamespace(HfHubHTTPError=HfHubHTTPError,
                                      LocalEntryNotFoundError=LocalEntryNotFoundError,
                                      OfflineModeIsEnabled=OfflineModeIsEnabled)},
        "pyannote": {},
        "pyannote.audio": {"Pipeline": SimpleNamespace(from_pretrained=from_pretrained)},
    }
    for name, contents in fakes.items():
        module = ModuleType(name)
        vars(module).update(contents)
        monkeypatch.setitem(sys.modules, name, module)
    monkeypatch.setenv("PYANNOTE_METRICS_ENABLED", "")  # so monkeypatch restores it afterwards
    monkeypatch.delenv("PYANNOTE_METRICS_ENABLED")
    return state


def test_missing_token(hub):
    hub.token = None
    with pytest.raises(SystemExit, match="no Hugging Face token"):
        minusvoice.load_pipeline()


@pytest.mark.parametrize("problem, message", [
    (HfHubHTTPError(401), "rejected your token"),
    (HfHubHTTPError(403), "Accept its terms at https://huggingface.co/pyannote/"),
    (HfHubHTTPError(500), "HTTP 500"),
    (LocalEntryNotFoundError(), "could not reach Hugging Face"),
    (None, "could not load"),
])
def test_model_errors(hub, capsys, problem, message):
    hub.result = problem
    with pytest.raises(SystemExit, match=message) as error:
        minusvoice.load_pipeline()
    assert "hf_fake" not in str(error.value)
    assert capsys.readouterr().out == ""


def test_usage_statistics_are_off_by_default(hub, monkeypatch):
    hub.result = "pipeline"
    assert minusvoice.load_pipeline() == "pipeline"
    assert os.environ["PYANNOTE_METRICS_ENABLED"] == "false"
    monkeypatch.setenv("PYANNOTE_METRICS_ENABLED", "true")
    minusvoice.load_pipeline()
    assert os.environ["PYANNOTE_METRICS_ENABLED"] == "true"


@pytest.mark.parametrize("platform, enabled", [("darwin", False), ("linux", True)])
def test_onednn_is_off_during_detection_on_macs(hub, monkeypatch, platform, enabled):
    """It fails there with "could not create a primitive", depending on the recording's length."""
    backend = SimpleNamespace(enabled=True)

    @contextlib.contextmanager
    def flags(enabled):
        backend.enabled, before = enabled, backend.enabled
        yield
        backend.enabled = before

    def pipeline(file):
        assert backend.enabled is enabled
        turns = [(SimpleNamespace(start=1.0, end=2.0), "track", "A")]
        return SimpleNamespace(speaker_diarization=SimpleNamespace(
            itertracks=lambda yield_label: turns))

    monkeypatch.setitem(sys.modules, "torch", SimpleNamespace(
        cuda=SimpleNamespace(is_available=lambda: False), from_numpy=lambda array: array,
        backends=SimpleNamespace(mkldnn=SimpleNamespace(flags=flags))))
    monkeypatch.setattr(sys, "platform", platform)
    hub.result = pipeline
    assert minusvoice.diarize(np.zeros((8000, 1)), 8000) == [(1.0, 2.0, "A")]
    assert backend.enabled
