"""Groups and entitlements: the Accesses API, the rules, and every content endpoint refusing
what the user's entitlements do not cover (one test per entitlement, and a user in no group).

Marked `ungrouped`: the users the app makes join no group here (conftest)."""

import hashlib
import json
import logging
import sqlite3

import pyotp
import pytest
from fastapi.testclient import TestClient

from app import queries
from app.core import db
from app.domain import entitlements, snapshot
from app.main import app
from app.queries.users import USER_COLUMNS, User

from .conftest import connect
from .test_auth import login
from .test_book_annotations import REGION, annotate
from .test_books import finished, submit
from .test_catalog import KOKU
from .test_upload import submit as submit_video
from .test_upload import uploaded
from .test_users import USER_PASSWORD, create, register, user_login

pytestmark = pytest.mark.ungrouped
COPYRIGHTS = ["none", "kanninkan", "kacem_zoughari", "standard"]
COPYRIGHTS_SORTED = sorted(COPYRIGHTS)
DOWNLOADS = sorted(f"download_{c}" for c in COPYRIGHTS)  # one per copyright, to save its books' PDF


def sql(query, *args):
    con = connect()
    with con:
        return con.execute(query, args).fetchall()


@pytest.fixture
def admin(client, admin_secret):
    assert login(client, admin_secret).status_code == 200
    return client


def user_id(admin, username):
    return next(u["id"] for u in admin.get("/api/admin/users").json() if u["username"] == username)


def group_id(admin, name):
    return next(g["id"] for g in admin.get("/api/admin/groups").json() if g["name"] == name)


def join(admin, username, *groups):
    r = admin.put(f"/api/admin/users/{user_id(admin, username)}/groups", json={"groups": [*groups]})
    assert r.status_code == 204, r.text
    entitlements.flush()


def as_user(con, username):
    """The user as a request sees them (the session's columns)."""
    row = con.execute(f'SELECT {USER_COLUMNS} FROM "user" u WHERE u.username = ?', (username,)).fetchone()
    return User.from_row(row)


def held(username):
    query = 'SELECT e.entitlement FROM user_has_entitlement e JOIN "user" u ON u.id = e.user WHERE u.username = ?'
    return sorted(e for (e,) in sql(query, username))


def matrix(admin):
    return {row["group"]: row["entitlements"] for row in admin.get("/api/admin/group-entitlements").json()}


def save_matrix(admin, rows):
    body = [{"group": g, "entitlements": e} for g, e in rows.items()]
    return admin.put("/api/admin/group-entitlements", json=body)


def logged_in(admin, username, role="content_mgmt"):
    secret = register(create(admin, username, role))
    return user_login(username, USER_PASSWORD, pyotp.TOTP(secret).now())


# --- the rules ---


def test_rules_match_every_key():
    assert entitlements.matches({"copyright": ["a", "b"]}, {"copyright": "b"})
    assert not entitlements.matches({"copyright": ["a"]}, {"copyright": "b"})
    assert not entitlements.matches({"copyright": ["a"]}, {"copyright": None})
    assert entitlements.matches({}, {"copyright": "a"})  # no condition: everything
    assert not entitlements.matches({"copyright": "a"}, {"copyright": "a"})  # malformed: never
    assert not entitlements.matches(["copyright"], {"copyright": "a"})


def test_what_needs_nothing_is_seen_by_nobody():
    user = User(1, "u", None, "admin", None, frozenset(), frozenset(COPYRIGHTS))
    assert entitlements.allowed(user, ["none", "standard"])
    assert not entitlements.allowed(user, [])
    assert not entitlements.allowed(User(1, "u", None, "admin", None, frozenset()), ["none"])


def test_the_seeded_entitlements_and_groups(admin):
    assert admin.get("/api/admin/entitlements").json() == [
        {"id": "none", "name": "No copyright"},
        {"id": "kanninkan", "name": "Kanninkan"},
        {"id": "kacem_zoughari", "name": "Kacem Zoughari"},
        {"id": "standard", "name": "Standard"},
        {"id": "download_none", "name": "Download: No copyright"},
        {"id": "download_kanninkan", "name": "Download: Kanninkan"},
        {"id": "download_kacem_zoughari", "name": "Download: Kacem Zoughari"},
        {"id": "download_standard", "name": "Download: Standard"},
    ]
    french = admin.get("/api/admin/entitlements", headers={"Accept-Language": "fr"}).json()
    assert french[0] == {"id": "none", "name": "Sans droit d\u2019auteur"}
    assert french[5] == {"id": "download_kanninkan", "name": "T\u00e9l\u00e9chargement : Kanninkan"}
    groups = admin.get("/api/admin/groups").json()
    assert [(g["name"], g["members"]) for g in groups] == [("guest", 0), ("kohai", 0), ("senpai", 0)]
    ids = {g["name"]: g["id"] for g in groups}
    assert matrix(admin) == {
        ids["senpai"]: [*DOWNLOADS, *COPYRIGHTS_SORTED],  # the downloads too
        ids["kohai"]: ["kanninkan", "none"],
        ids["guest"]: ["kanninkan", "none"],
    }
    # Nobody is in a group at first: the admin included.
    assert [u["groups"] for u in admin.get("/api/admin/users").json()] == [[]]
    assert held("admin") == []


# --- the Accesses API ---


def test_groups_added_and_removed(admin, caplog):
    r = admin.post("/api/admin/groups", json={"name": "Shidoshi"})
    assert r.status_code == 201
    shidoshi = r.json()
    assert shidoshi == {"id": shidoshi["id"], "name": "Shidoshi", "members": 0}
    assert f"group.created group_id={shidoshi['id']} group_name=Shidoshi" in caplog.text
    r = admin.post("/api/admin/groups", json={"name": "SHIDOSHI"})  # case ignored
    assert (r.status_code, r.json()["code"]) == (409, "group.exists")
    for name in ("", " padded ", "x" * 65):
        assert admin.post("/api/admin/groups", json={"name": name}).status_code == 422
    assert [g["name"] for g in admin.get("/api/admin/groups").json()] == ["guest", "kohai", "senpai", "Shidoshi"]

    assert admin.delete(f"/api/admin/groups/{shidoshi['id']}").status_code == 204
    assert "group.deleted" in caplog.text
    r = admin.delete(f"/api/admin/groups/{shidoshi['id']}")
    assert (r.status_code, r.json()["code"]) == (404, "group.unknown")


def test_a_users_groups_give_their_entitlements(admin, caplog):
    create(admin)
    kenji = user_id(admin, "kenji")
    kohai, guest = group_id(admin, "kohai"), group_id(admin, "guest")
    join(admin, "kenji", kohai, guest, kohai)
    assert held("kenji") == ["kanninkan", "none"]
    users = {u["username"]: u for u in admin.get("/api/admin/users").json()}
    assert users["kenji"]["groups"] == sorted([kohai, guest])
    assert f"user.groups_changed target_user_id={kenji}" in caplog.text
    assert {g["name"]: g["members"] for g in admin.get("/api/admin/groups").json()}["kohai"] == 1

    caplog.clear()
    join(admin, "kenji", kohai, guest)  # no change: no event
    assert "user.groups_changed" not in caplog.text
    join(admin, "kenji", group_id(admin, "senpai"))
    assert held("kenji") == [*DOWNLOADS, *COPYRIGHTS_SORTED]
    join(admin, "kenji")
    assert held("kenji") == []

    r = admin.put(f"/api/admin/users/{kenji}/groups", json={"groups": [9999]})
    assert (r.status_code, r.json()["code"]) == (404, "group.unknown")
    r = admin.put("/api/admin/users/9999/groups", json={"groups": []})
    assert (r.status_code, r.json()["code"]) == (404, "user.unknown")
    assert admin.put("/api/admin/users/0/groups", json={"groups": []}).status_code == 404  # the deleted user


def test_removing_a_group_takes_its_entitlements(admin):
    create(admin)
    join(admin, "kenji", group_id(admin, "senpai"), group_id(admin, "kohai"))
    assert admin.delete(f"/api/admin/groups/{group_id(admin, 'senpai')}").status_code == 204
    entitlements.flush()
    assert held("kenji") == ["kanninkan", "none"]
    assert [u["groups"] for u in admin.get("/api/admin/users").json() if u["username"] == "kenji"] == [
        [group_id(admin, "kohai")]
    ]


def test_the_matrix_saved_whole(admin, caplog):
    create(admin)
    guest, kohai = group_id(admin, "guest"), group_id(admin, "kohai")
    join(admin, "kenji", guest)
    rows = matrix(admin)
    rows[guest] = ["standard", "none", "standard"]
    del rows[kohai]  # left out: gives none
    assert save_matrix(admin, rows).status_code == 204
    entitlements.flush()
    assert matrix(admin)[guest] == ["none", "standard"]
    assert matrix(admin)[kohai] == []
    assert held("kenji") == ["none", "standard"]
    assert "group.entitlements_changed" in caplog.text
    assert f"{guest}:standard" in caplog.text and f"{kohai}:kanninkan" in caplog.text

    caplog.clear()
    assert save_matrix(admin, matrix(admin)).status_code == 204  # unchanged: no event
    assert "group.entitlements_changed" not in caplog.text
    r = save_matrix(admin, {**rows, 9999: ["none"]})
    assert (r.status_code, r.json()["code"]) == (404, "group.unknown")
    r = save_matrix(admin, {guest: ["gold"]})
    assert (r.status_code, r.json()) == (
        422,
        {"code": "entitlement.unknown", "detail": "Unknown entitlement: gold", "params": {"entitlement": "gold"}},
    )
    assert save_matrix(admin, {guest: ["Not an ID"]}).status_code == 422
    assert matrix(admin)[guest] == ["none", "standard"]  # nothing saved


def test_accesses_need_user_mgmt(admin):
    kenji = logged_in(admin, "kenji", "content_mgmt")
    for method, path in [
        ("get", "/api/admin/groups"),
        ("post", "/api/admin/groups"),
        ("delete", "/api/admin/groups/1"),
        ("put", "/api/admin/users/1/groups"),
        ("get", "/api/admin/entitlements"),
        ("get", "/api/admin/group-entitlements"),
        ("put", "/api/admin/group-entitlements"),
    ]:
        assert getattr(kenji, method)(path).status_code == 403, path


def test_a_failed_recomputation_is_logged(admin, monkeypatch, caplog):
    def broken(con, user_ids):
        raise sqlite3.OperationalError("disk I/O error")

    join(admin, "admin", group_id(admin, "guest"))
    monkeypatch.setattr(queries.entitlements, "recompute_users", broken)
    with caplog.at_level(logging.ERROR):
        assert save_matrix(admin, {group_id(admin, "guest"): ["standard"]}).status_code == 204
        entitlements.flush()
    assert "Entitlements: recomputation failed" in caplog.text
    assert held("admin") == ["kanninkan", "none"]  # as before


def test_everything_computed_again_at_startup(admin, tmp_path):
    join(admin, "admin", group_id(admin, "kohai"))
    sql("DELETE FROM user_has_entitlement")
    sql(
        "INSERT INTO video (sha256sum, original_sha256, original_filename, uploaded_at, status, copyright)"
        " VALUES (?, ?, 'a.mp4', '2026-01-01T00:00:00Z', 'published', 'standard')",
        "a" * 64,
        "b" * 64,
    )
    assert submit(admin, finished(admin), copyright="none", tags=[]).status_code == 201
    sql("DELETE FROM book_entitlement")
    with TestClient(app, base_url="https://testserver"):  # a restart
        pass
    assert held("admin") == ["kanninkan", "none"]
    assert sql("SELECT video, entitlement FROM video_entitlement") == [(1, "standard")]
    assert sql("SELECT book, entitlement FROM book_entitlement") == [(1, "none")]


def test_a_vanished_resource_needs_nothing(admin):
    con = db.connect()
    try:
        with db.write(con):
            entitlements.entitle_video(con, 9999)
            entitlements.entitle_book(con, 9999)
    finally:
        con.close()
    assert sql("SELECT count(*) FROM video_entitlement") == [(0,)]


def test_computed_at_each_write_that_sets_a_copyright(admin):
    """Upload submit, Videos page save, book submit and book edit: each write sets the rows
    of its own resource, the one entitlement whose rule matches."""
    for n, c in enumerate(COPYRIGHTS, start=1):
        r = submit_video(admin, uploaded(admin, sha=f"{n:064x}"), segments=(), tags=[], copyright=c)
        assert r.status_code == 201, r.text
        video = r.json()["id"]
        assert sql("SELECT entitlement FROM video_entitlement WHERE video = ?", video) == [(c,)]
        r = submit(admin, finished(admin, sha=hashlib.sha256(c.encode()).hexdigest(), size=100), copyright=c, tags=[])
        assert r.status_code == 201, r.text
        assert sql("SELECT entitlement FROM book_entitlement WHERE book = ?", r.json()["id"]) == [(c,)]
    assert sql("SELECT count(*) FROM video_entitlement") == [(4,)]
    assert sql("SELECT count(*) FROM book_entitlement") == [(4,)]

    join(admin, "admin", group_id(admin, "senpai"))  # the admin edits what it sees
    sql("UPDATE video SET status = 'published', sha256sum = original_sha256")
    sql("UPDATE book SET status = 'published'")
    video, book = 1, 1
    for c in reversed(COPYRIGHTS):
        body = {"all_segments_done": False, "copyright": c, "tags": [], "segments": []}
        r = admin.put(f"/api/videos/{video}/annotations", json=body)
        assert r.status_code == 200, r.text
        assert sql("SELECT entitlement FROM video_entitlement WHERE video = ?", video) == [(c,)]
        body = {"copyright": c, "reference": {"type": "book", "title": "T"}, "tags": []}
        r = admin.put(f"/api/books/{book}", json=body)
        assert r.status_code == 200, r.text
        assert sql("SELECT entitlement FROM book_entitlement WHERE book = ?", book) == [(c,)]
    # The others untouched.
    assert sql("SELECT video, entitlement FROM video_entitlement WHERE video <> 1 ORDER BY video") == [
        (2, "kanninkan"),
        (3, "kacem_zoughari"),
        (4, "standard"),
    ]


# --- the content, one video and one book per copyright ---


def add_content(admin):
    """For each copyright: a published video with a segment of Koku and a published book
    with the word "quokka" on its page 1 and a region note (with its crop) about Koku. The
    admin is in "senpai" to make them. {copyright: (video, segment, book, annotation)}"""
    join(admin, "admin", group_id(admin, "senpai"))
    sql("INSERT INTO performer (id, name) VALUES ('hatsumi', 'Hatsumi')")
    out = {}
    for n, c in enumerate(COPYRIGHTS, start=1):
        sha = f"{n:064x}"
        video = sql(
            "INSERT INTO video (sha256sum, original_sha256, original_filename, uploaded_at, status, thumbnail,"
            " duration_s, copyright) VALUES (?, ?, ?, '2026-01-01T00:00:00Z', 'published', 'thumb.jpg', 60, ?)"
            " RETURNING id",
            sha,
            f"{n + 100:064x}",
            f"{c}.mp4",
            c,
        )[0][0]
        segment = sql(
            "INSERT INTO segment (video, technique, begin_s, end_s, performer) VALUES (?, ?, 1, 9, 'hatsumi')"
            " RETURNING id",
            video,
            KOKU,
        )[0][0]
        sql("INSERT INTO video_entitlement SELECT ?, ? ", video, c)  # as the app computes them
        pdf = hashlib.sha256(c.encode()).hexdigest()
        r = submit(admin, finished(admin, sha=pdf, size=100), copyright=c, tags=[])
        assert r.status_code == 201, r.text
        book = r.json()["id"]
        sql("UPDATE book SET status = 'published', directory = ?, thumbnail = 'thumb.jpg' WHERE id = ?", pdf, book)
        r = admin.put(f"/api/books/{book}/text", json={"first": 1, "pages": [f"quokka {c}"], "last": True})
        assert r.status_code == 204, r.text
        annotation = annotate(admin, book, {**REGION, "note": f"quokka {c}"}).json()["id"]
        sql("UPDATE book_annotation SET image = 'note-1.jpg' WHERE id = ?", annotation)
        out[c] = (video, segment, book, annotation)
    return out


def catalogue(client):
    """The catalogue file the user gets (through nginx: read from the snapshot's folder)."""
    target = client.get("/api/catalog").headers["x-accel-redirect"]
    return json.loads((snapshot.catalog_dir() / "versions" / target.split("/", 2)[2]).read_text())


def media(client, path):
    return client.get(path).status_code


@pytest.mark.parametrize("copyright_", COPYRIGHTS)
def test_each_entitlement_opens_its_videos_and_books_only(admin, monkeypatch, copyright_):
    monkeypatch.setenv("VIDEONINJA_X_ACCEL", "1")
    content = add_content(admin)
    group = admin.post("/api/admin/groups", json={"name": f"only {copyright_}"}).json()["id"]
    assert save_matrix(admin, {**matrix(admin), group: [copyright_]}).status_code == 204
    kenji = logged_in(admin, "kenji")
    join(admin, "kenji", group)
    assert held("kenji") == [copyright_]
    mine = content[copyright_]
    video, segment, book, annotation = mine

    data = catalogue(kenji)
    assert [s["id"] for s in data["segments"]] == [segment]
    assert data["techniques"] and data["schools"]
    assert [v["id"] for v in kenji.get("/api/videos").json()] == [video]
    assert [b["id"] for b in kenji.get("/api/books").json()] == [book]
    notes = kenji.get(f"/api/techniques/{KOKU}/book-notes").json()
    assert [n["id"] for n in notes] == [annotation]
    found = kenji.get("/api/search?q=quokka").json()
    assert [(p["book"], p["page"]) for p in found["pages"]] == [(book, 1)]
    assert [a["id"] for a in found["annotations"]] == [annotation]

    for c, (v, s, b, a) in content.items():
        ok = 200 if c == copyright_ else 404
        assert media(kenji, f"/media/segment/{s}") == ok, c
        assert kenji.head(f"/media/segment/{s}").status_code == ok, c
        assert media(kenji, f"/media/segment/{s}/thumbnail") == ok, c
        assert media(kenji, f"/media/video/{v}") == ok, c
        assert media(kenji, f"/media/video/{v}/thumbnail") == ok, c
        assert media(kenji, f"/api/videos/{v}/annotations") == ok, c
        assert media(kenji, f"/media/book/{b}") == ok, c
        assert media(kenji, f"/media/book/{b}/thumbnail") == ok, c
        assert media(kenji, f"/media/book-annotation/{a}/image") == ok, c
        assert media(kenji, f"/api/books/{b}") == ok, c
        assert media(kenji, f"/api/books/{b}/annotations") == ok, c
        if ok == 404:  # writes to what one may not read: as if it did not exist
            assert kenji.patch(f"/api/book-annotations/{a}", json={"note": "x"}).status_code == 404
            assert kenji.put(f"/api/book-annotations/{a}/image", json={"upload": "0" * 32}).status_code == 404
            assert kenji.delete(f"/api/book-annotations/{a}").status_code == 404
            assert annotate(kenji, b).status_code == 404
            r = kenji.put(f"/api/books/{b}/text", json={"first": 1, "pages": ["x"], "last": True})
            assert r.status_code == 404
            assert kenji.put(f"/api/books/{b}/thumbnail", json={"upload": "0" * 32}).status_code == 404
            body = {"copyright": "none", "reference": {"type": "book", "title": "T"}, "tags": []}
            assert kenji.put(f"/api/books/{b}", json=body).status_code == 404
            body = {"all_segments_done": False, "copyright": "none", "tags": [], "segments": []}
            assert kenji.put(f"/api/videos/{v}/annotations", json=body).status_code == 404


def test_a_user_in_no_group_sees_the_structure_only(admin, monkeypatch):
    """Schools, sections and techniques for everybody; no segment, video, book nor book note."""
    monkeypatch.setenv("VIDEONINJA_X_ACCEL", "1")
    content = add_content(admin)
    admin_data = catalogue(admin)
    assert len(admin_data["segments"]) == 4 and admin_data["performers"] == [{"id": "hatsumi", "name": "Hatsumi"}]
    plain = logged_in(admin, "kenji", "user")
    data = catalogue(plain)
    assert data["segments"] == [] and data["performers"] == []
    for key in ("schools", "categories", "sections", "techniques", "tags"):
        assert data[key] == admin_data[key], key
    assert plain.get(f"/api/techniques/{KOKU}/book-notes").json() == []
    assert plain.get("/api/search?q=quokka").json()["annotations"] == []
    for _, segment, _, annotation in content.values():
        assert media(plain, f"/media/segment/{segment}") == 404
        assert media(plain, f"/media/book-annotation/{annotation}/image") == 404
    manager = logged_in(admin, "mei", "content_mgmt")
    assert manager.get("/api/videos").json() == []
    assert manager.get("/api/books").json() == []
    assert manager.get("/api/search?q=quokka").json()["pages"] == []


def test_an_edit_out_of_the_editors_reach_still_answers(admin):
    content = add_content(admin)
    kenji = logged_in(admin, "kenji")
    kohai = group_id(admin, "kohai")
    join(admin, "kenji", kohai)
    video, _, book, _ = content["kanninkan"]
    body = {"copyright": "standard", "reference": {"type": "book", "title": "T"}, "tags": []}
    r = kenji.put(f"/api/books/{book}", json=body)
    assert (r.status_code, r.json()["copyright"]) == (200, "standard")
    assert kenji.get(f"/api/books/{book}").status_code == 404  # now out of reach
    assert sql("SELECT entitlement FROM book_entitlement WHERE book = ?", book) == [("standard",)]
    segments = admin.get(f"/api/videos/{video}/annotations").json()["segments"]
    body = {"all_segments_done": True, "copyright": "standard", "tags": [], "segments": segments}
    r = kenji.put(f"/api/videos/{video}/annotations", json=body)
    assert (r.status_code, r.json()["copyright"]) == (200, "standard")
    assert kenji.get(f"/api/videos/{video}/annotations").status_code == 404
    assert sql("SELECT entitlement FROM video_entitlement WHERE video = ?", video) == [("standard",)]


def test_a_catalogue_for_a_set_just_held(admin, monkeypatch):
    """The set's file is made at once when the user gets it before the scheduled rebuild;
    a set held no longer by then (groups changed meanwhile): 503."""
    monkeypatch.setenv("VIDEONINJA_X_ACCEL", "1")
    snapshot.rebuild()
    sql("INSERT INTO user_has_group SELECT 1, id FROM \"group\" WHERE name = 'guest'")
    sql("INSERT INTO user_has_entitlement VALUES (1, 'none'), (1, 'kanninkan')")
    assert "kanninkan,none" not in snapshot.current()[1]["catalog"]
    assert admin.get("/api/catalog").status_code == 200
    assert "kanninkan,none" in snapshot.current()[1]["catalog"]
    monkeypatch.setattr(snapshot, "rebuild", lambda: ("v", {"catalog": {}}))
    monkeypatch.setattr(snapshot, "current", lambda: ("v", {"catalog": {}}))
    r = admin.get("/api/catalog")
    assert (r.status_code, r.json()["code"]) == (503, "catalog.unavailable")


def test_one_file_per_set_held(admin):
    create(admin, "kenji")
    create(admin, "mei")
    join(admin, "kenji", group_id(admin, "kohai"))
    join(admin, "mei", group_id(admin, "guest"))
    snapshot.flush()
    _, manifest = snapshot.rebuild()
    assert sorted(manifest["catalog"]) == ["", "kanninkan,none"]  # the admin: none; kenji and mei: the same
    assert sorted(manifest["catalog"][""]) == ["en", "fr"]


# --- downloads: one entitlement per copyright, besides reading ---


@pytest.mark.parametrize("copyright_", COPYRIGHTS)
def test_a_download_entitlement_lets_its_books_be_saved(admin, monkeypatch, caplog, copyright_):
    """Reading a book lets the viewer get its PDF; saving it (the download link, the browser
    opening the PDF itself) also needs the copyright's download entitlement."""
    monkeypatch.setenv("VIDEONINJA_X_ACCEL", "1")
    content = add_content(admin)
    group = admin.post("/api/admin/groups", json={"name": f"read {copyright_}"}).json()["id"]
    assert save_matrix(admin, {**matrix(admin), group: [copyright_]}).status_code == 204
    kenji = logged_in(admin, "kenji")
    join(admin, "kenji", group)
    book = content[copyright_][2]
    navigate = {"Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document"}

    # Reading only: shown, the viewer gets the PDF, nothing to save.
    assert [(b["id"], b["downloadable"]) for b in kenji.get("/api/books").json()] == [(book, False)]
    assert kenji.get(f"/api/books/{book}").json()["downloadable"] is False
    viewer = kenji.get(f"/media/book/{book}", headers={"Sec-Fetch-Mode": "cors", "Sec-Fetch-Dest": "empty"})
    assert viewer.status_code == 200 and viewer.headers["x-accel-redirect"].startswith("/protected-book/")
    assert kenji.get(f"/media/book/{book}").status_code == 200  # no such header (not a browser): the viewer's
    with caplog.at_level(logging.INFO, logger="app.audit"):
        for r in (kenji.get(f"/media/book/{book}/download"), kenji.get(f"/media/book/{book}", headers=navigate)):
            assert (r.status_code, r.json()["code"]) == (403, "book.download_denied")
    assert caplog.text.count(f"book.download_denied book_id={book}") == 2

    # Its download entitlement too: saved.
    downloads = f"download_{copyright_}"
    assert save_matrix(admin, {**matrix(admin), group: [copyright_, downloads]}).status_code == 204
    entitlements.flush()
    assert held("kenji") == sorted([copyright_, downloads])
    assert kenji.get(f"/api/books/{book}").json()["downloadable"] is True
    for r in (kenji.get(f"/media/book/{book}/download"), kenji.get(f"/media/book/{book}", headers=navigate)):
        assert r.status_code == 200
        assert (
            r.headers["x-accel-redirect"]
            == f"/protected-book/{user_id(admin, 'kenji')}/" + r.headers["x-accel-redirect"].split("/", 3)[3]
        )
    # Every other copyright's book: unreadable, so absent (404), downloads or not.
    for c, (_, _, other, _) in content.items():
        if c != copyright_:
            for path in (f"/media/book/{other}/download", f"/media/book/{other}"):
                assert kenji.get(path, headers=navigate).status_code == 404, (c, path)


def test_a_download_entitlement_alone_reads_nothing(admin, monkeypatch):
    """Downloading needs reading: download_kanninkan without kanninkan neither shows nor saves."""
    monkeypatch.setenv("VIDEONINJA_X_ACCEL", "1")
    content = add_content(admin)
    group = admin.post("/api/admin/groups", json={"name": "downloads only"}).json()["id"]
    assert save_matrix(admin, {**matrix(admin), group: ["download_kanninkan"]}).status_code == 204
    kenji = logged_in(admin, "kenji")
    join(admin, "kenji", group)
    book = content["kanninkan"][2]
    assert kenji.get("/api/books").json() == []
    assert kenji.get(f"/media/book/{book}/download").status_code == 404
    assert kenji.get(f"/media/book/{book}").status_code == 404
    con = db.connect()
    try:
        assert entitlements.can_download(con, as_user(con, "kenji"), book) is False
        assert entitlements.can_download(con, as_user(con, "admin"), 9999) is False  # no such book
    finally:
        con.close()


def test_a_book_no_download_rule_matches_is_saved_by_nobody(admin, monkeypatch):
    """As for reading: what no download rule names needs none, and nobody saves it."""
    monkeypatch.setenv("VIDEONINJA_X_ACCEL", "1")
    content = add_content(admin)  # the admin is in senpai: every entitlement
    book = content["standard"][2]
    assert admin.get(f"/api/books/{book}").json()["downloadable"] is True
    sql("UPDATE entitlement SET rule = '{\"copyright\":[\"elsewhere\"]}' WHERE id = 'download_standard'")
    assert admin.get(f"/api/books/{book}").json()["downloadable"] is False
    assert admin.get(f"/media/book/{book}/download").json()["code"] == "book.download_denied"
    assert admin.get(f"/media/book/{book}").status_code == 200  # still read in the viewer


def test_downloads_change_no_catalogue(admin):
    """The catalogue depends on what one reads: the same file with or without downloads."""
    create(admin, "kenji")
    create(admin, "mei")
    reads = admin.post("/api/admin/groups", json={"name": "reads"}).json()["id"]
    saves = admin.post("/api/admin/groups", json={"name": "reads and saves"}).json()["id"]
    body = {**matrix(admin), reads: ["kanninkan"], saves: ["kanninkan", "download_kanninkan"]}
    assert save_matrix(admin, body).status_code == 204
    join(admin, "kenji", reads)
    join(admin, "mei", saves)
    entitlements.flush()
    con = db.connect()
    try:
        assert queries.entitlements.held_sets(con) == [[], ["kanninkan"]]
        kenji, mei = as_user(con, "kenji"), as_user(con, "mei")
    finally:
        con.close()
    assert (kenji.entitlements, kenji.downloads) == ({"kanninkan"}, frozenset())
    assert (mei.entitlements, mei.downloads) == ({"kanninkan"}, {"download_kanninkan"})
    assert snapshot.set_key(kenji.entitlements) == snapshot.set_key(mei.entitlements)
