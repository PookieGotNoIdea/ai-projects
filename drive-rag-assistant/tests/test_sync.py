import numpy as np
import pytest

from api import sync as sync_mod
from search import store


def _fake_embed(texts):
    """Deterministic lightweight embeddings for isolated sync unit tests."""
    return np.ones((len(texts), 4), dtype="float32")


@pytest.fixture
def isolated_sync(tmp_path, monkeypatch):
    index_path = tmp_path / "index.pkl"
    monkeypatch.setattr(store, "PATH", str(index_path))
    monkeypatch.setenv("DRIVE_FOLDER_ID", "test-root-folder")
    monkeypatch.setenv("EXCLUDE_FOLDERS", "Restricted,Archive")
    monkeypatch.setattr(sync_mod, "embed", _fake_embed)
    return index_path


def _make_file(fid, name, folder="Policies", modified="2026-01-01T00:00:00Z", mime="text/plain"):
    return {
        "id": fid,
        "name": name,
        "mimeType": mime,
        "modifiedTime": modified,
        "folder": folder,
    }


def test_sync_new_documents_and_excluded_folders(isolated_sync, monkeypatch):
    files = [
        _make_file("id_1", "Refund_Policy.txt", folder="Policies"),
        _make_file("id_2", "Leadership_Compensation.txt", folder="Restricted"),
        _make_file("id_3", "Old_Policy.txt", folder="Policies/Archive"),
    ]
    contents = {
        "id_1": b"Refunds are allowed within 14 days.",
        "id_2": b"Confidential compensation.",
        "id_3": b"Outdated policy.",
    }
    monkeypatch.setattr(sync_mod.gdrive, "list_files", lambda _fid: files)
    monkeypatch.setattr(sync_mod.gdrive, "download", lambda f: contents[f["id"]])

    report = sync_mod.sync()

    assert report["indexed"] == ["Refund_Policy.txt"]
    assert report["unchanged"] == []
    assert report["removed"] == []
    assert report["skipped"] == [
        {"file": "Leadership_Compensation.txt", "reason": "excluded folder"},
        {"file": "Old_Policy.txt", "reason": "excluded folder"},
    ]
    assert isolated_sync.is_file()
    docs = store.load()
    assert list(docs.keys()) == ["id_1"]
    assert docs["id_1"]["file_name"] == "Refund_Policy.txt"
    assert docs["id_1"]["source"] == "gdrive"


def test_sync_unchanged_documents_skips_download(isolated_sync, monkeypatch):
    files = [_make_file("id_1", "SOP.txt", folder="SOPs")]
    monkeypatch.setattr(sync_mod.gdrive, "list_files", lambda _fid: files)
    monkeypatch.setattr(sync_mod.gdrive, "download", lambda _f: b"Report lost laptops.")

    first = sync_mod.sync()
    assert first["indexed"] == ["SOP.txt"]

    def _fail_if_called(_f):
        raise AssertionError("download() should not be called for unchanged files")

    monkeypatch.setattr(sync_mod.gdrive, "download", _fail_if_called)
    second = sync_mod.sync()

    assert second["indexed"] == []
    assert second["unchanged"] == ["SOP.txt"]
    assert second["removed"] == []


def test_sync_edited_document_updates_chunks(isolated_sync, monkeypatch):
    v1 = [_make_file("id_1", "Refund_Policy.txt", modified="2026-01-01T00:00:00Z")]
    monkeypatch.setattr(sync_mod.gdrive, "list_files", lambda _fid: v1)
    monkeypatch.setattr(sync_mod.gdrive, "download", lambda _f: b"Refund within 14 days.")
    sync_mod.sync()

    v2 = [_make_file("id_1", "Refund_Policy.txt", modified="2026-01-02T00:00:00Z")]
    monkeypatch.setattr(sync_mod.gdrive, "list_files", lambda _fid: v2)
    monkeypatch.setattr(sync_mod.gdrive, "download", lambda _f: b"Refund within 10 days.")
    report = sync_mod.sync()

    assert report["indexed"] == ["Refund_Policy.txt"]
    assert report["unchanged"] == []
    docs = store.load()
    assert "10 days" in " ".join(docs["id_1"]["chunks"])


def test_sync_renamed_document_updates_filename(isolated_sync, monkeypatch):
    v1 = [_make_file("id_sop", "IT_Security_SOP.txt", folder="SOPs")]
    monkeypatch.setattr(sync_mod.gdrive, "list_files", lambda _fid: v1)
    monkeypatch.setattr(sync_mod.gdrive, "download", lambda _f: b"Lock your screen.")
    sync_mod.sync()

    v2 = [_make_file("id_sop", "SOP-SEC-014.txt", folder="SOPs")]
    monkeypatch.setattr(sync_mod.gdrive, "list_files", lambda _fid: v2)
    report = sync_mod.sync()

    assert report["indexed"] == ["SOP-SEC-014.txt"]
    assert report["removed"] == []
    docs = store.load()
    assert docs["id_sop"]["file_name"] == "SOP-SEC-014.txt"


def test_sync_deleted_document_is_removed(isolated_sync, monkeypatch):
    v1 = [
        _make_file("id_1", "Employee_Handbook.txt", folder="HR"),
        _make_file("id_2", "Leave_Policy.txt", folder="HR"),
    ]
    monkeypatch.setattr(sync_mod.gdrive, "list_files", lambda _fid: v1)
    monkeypatch.setattr(sync_mod.gdrive, "download", lambda _f: b"Policy text.")
    sync_mod.sync()

    v2 = [_make_file("id_1", "Employee_Handbook.txt", folder="HR")]
    monkeypatch.setattr(sync_mod.gdrive, "list_files", lambda _fid: v2)
    report = sync_mod.sync()

    assert report["unchanged"] == ["Employee_Handbook.txt"]
    assert report["removed"] == ["Leave_Policy.txt"]
    docs = store.load()
    assert "id_2" not in docs
    assert "id_1" in docs


def test_sync_download_failure_preserves_existing_document(isolated_sync, monkeypatch):
    v1 = [_make_file("id_1", "Compliance_Policy.txt", modified="2026-01-01T00:00:00Z")]
    monkeypatch.setattr(sync_mod.gdrive, "list_files", lambda _fid: v1)
    monkeypatch.setattr(sync_mod.gdrive, "download", lambda _f: b"Original compliance text.")
    sync_mod.sync()

    v2 = [_make_file("id_1", "Compliance_Policy.txt", modified="2026-01-02T00:00:00Z")]
    monkeypatch.setattr(sync_mod.gdrive, "list_files", lambda _fid: v2)

    def _boom(_f):
        raise RuntimeError("transient network error")

    monkeypatch.setattr(sync_mod.gdrive, "download", _boom)
    report = sync_mod.sync()

    assert report["indexed"] == []
    assert report["removed"] == []
    assert len(report["skipped"]) == 1
    assert report["skipped"][0]["file"] == "Compliance_Policy.txt"
    assert "download failed" in report["skipped"][0]["reason"]

    docs = store.load()
    assert "id_1" in docs
    assert "Original compliance text." in " ".join(docs["id_1"]["chunks"])


def test_sync_empty_exclude_folders_does_not_skip_root_files(isolated_sync, monkeypatch):
    monkeypatch.setenv("EXCLUDE_FOLDERS", "")
    files = [_make_file("id_root", "Root_Notes.txt", folder="")]
    monkeypatch.setattr(sync_mod.gdrive, "list_files", lambda _fid: files)
    monkeypatch.setattr(sync_mod.gdrive, "download", lambda _f: b"Root level document.")

    report = sync_mod.sync()

    assert report["indexed"] == ["Root_Notes.txt"]
    assert report["skipped"] == []
