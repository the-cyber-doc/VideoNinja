"""The copyrights a video or a book falls under: listed in order, in the request's language."""

from .test_upload import admin  # noqa: F401 (fixture)
from .test_video_mgmt import sql

ENGLISH = [
    ("none", "No copyright", "Any publicly available content regardless of its origin."),
    (
        "kanninkan",
        "Kanninkan",
        "All content produced by the Kanninkan, including recordings of Kacem\u2019s seminar we organized.",
    ),
    ("kacem_zoughari", "Kacem Zoughari", "All books written by Kacem as well as Onmitsukage."),
    ("standard", "Standard", "All other copyrighted content."),
]


def rows(client, lang):
    r = client.get("/api/copyrights", headers={"Accept-Language": lang})
    assert r.status_code == 200
    return [(c["id"], c["name"], c["description"]) for c in r.json()]


def test_listed_in_order_and_translated(admin):  # noqa: F811
    assert rows(admin, "en") == ENGLISH
    french = rows(admin, "fr")
    assert [c[0] for c in french] == [c[0] for c in ENGLISH]
    assert french[0][1:] == (
        "Sans droit d\u2019auteur",
        "Tout contenu accessible publiquement, quelle que soit son origine.",
    )
    assert all(name and description for _, name, description in french)


def test_logged_in_users_only(admin):  # noqa: F811
    admin.cookies.clear()
    assert admin.get("/api/copyrights").status_code == 401


def test_each_says_whether_the_user_would_see_it(admin):  # noqa: F811
    entitled = lambda: {c["id"]: c["entitled"] for c in admin.get("/api/copyrights").json()}  # noqa: E731
    assert entitled() == dict.fromkeys(["none", "kanninkan", "kacem_zoughari", "standard"], True)  # conftest: senpai
    sql("DELETE FROM user_has_entitlement WHERE entitlement IN ('standard', 'none')")
    assert entitled() == {"none": False, "kanninkan": True, "kacem_zoughari": True, "standard": False}
