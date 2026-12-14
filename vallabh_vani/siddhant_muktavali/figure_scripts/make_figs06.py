#!/usr/bin/env python3
"""Figures for Siddhāntamuktāvalī Lecture 6 (2026-11-19). Writes build/figs06/*.png."""

import textwrap
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch, Polygon

plt.rcParams["font.family"] = "DejaVu Sans"
MAROON, OCHRE, TEAL = "#7B2D26", "#C46210", "#2C4A52"
SAND, PALE, GREY, INK = "#F5EDE0", "#FBF7F0", "#8A8078", "#2B2320"
OUT = Path(__file__).resolve().parent / "figs06"
OUT.mkdir(exist_ok=True)


def wrap(s, w):
    return "\n".join(
        "\n".join(textwrap.wrap(p, w)) if p else "" for p in s.split("\n")
    )


def canvas(h):
    fig, ax = plt.subplots(figsize=(6.2, h))
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis("off")
    fig.patch.set_facecolor(PALE)
    return fig, ax


def title(ax, s, y=96.5):
    ax.text(50, y, s, ha="center", va="center", fontsize=11.5, color=INK, weight="bold")


def box(ax, x, y, w, h, head=None, body=None, edge=TEAL, fill=SAND, bw=40,
        hs=8.5, bs=6.8, lw=1.2, hcolor=None, gap=4.5):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.012",
                                fc=fill, ec=edge, lw=lw))
    top = y + h
    if head:
        ax.text(x + w / 2, top - 2.2, head, ha="center", va="top", fontsize=hs,
                weight="bold", color=hcolor or edge)
    if body:
        ax.text(x + w / 2, top - (gap + 2.2 if head else 2.0), wrap(body, bw),
                ha="center", va="top", fontsize=bs, color=INK, linespacing=1.35)


def arrow(ax, x1, y1, x2, y2, color=OCHRE, lw=1.3):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle="-|>",
                                 mutation_scale=9, color=color, lw=lw))


def banner(ax, s, y=2, h=9, bw=78, size=7.2):
    ax.add_patch(FancyBboxPatch((3, y), 94, h, boxstyle="round,pad=0.012",
                                fc=OCHRE, ec=OCHRE))
    ax.text(50, y + h / 2, wrap(s, bw), ha="center", va="center", fontsize=size,
            color="white", weight="bold", linespacing=1.3)


def save(fig, name):
    fig.savefig(OUT / name, dpi=200, bbox_inches="tight", pad_inches=0.12,
                facecolor=fig.get_facecolor())
    plt.close(fig)


# 1 · two kinds of tādātmya
fig, ax = canvas(4.0)
title(ax, "Two kinds of tādātmya")
places = ["Gaṅgotrī", "Ṛṣikeśa", "Haridvāra", "Hastināpura", "Kāśī", "Prayāga", "Paṭnā", "Gaṅgāsāgara"]
ax.plot([6, 94], [84, 84], color=TEAL, lw=3, alpha=0.5)
for i, p in enumerate(places):
    x = 6 + i * 88 / 7
    ax.plot(x, 84, "o", color=TEAL, ms=4)
    ax.text(x, 88.5, p, ha="center", va="bottom", fontsize=6.2, color=INK)
ax.text(50, 79, "every place on it is the Gaṅgā", ha="center", va="top", fontsize=6.6,
        color=GREY, style="italic")
box(ax, 4, 14, 44, 60, "Jñāna: the One seen in all",
    "From Gaṅgotrī to Gaṅgāsāgara it is all the Gaṅgā; with jñāna every place is a tīrtha.\n\n"
    "Mother is Brahman, father is Brahman, money is Brahman: then why worship Bhagavān?\n\n"
    "True and acceptable at the level of the jñāna-mārga, its culmination; not advisable "
    "for a beginner. Tattvāsakti is jñāna.", bw=38, bs=6.6)
box(ax, 52, 14, 44, 60, "Bhakti: all seen in one",
    "Tvam eva mātā ca pitā tvam eva … tvam eva sarvaṁ mama deva deva: one deva taken as "
    "everything.\n\nA bhakta of Kāśī, of Prayāga, of Haridvāra: bhakti needs one object.\n\n"
    "Lakṣmaṇa knew none of Sītā's ornaments but her anklets: his bhakti was to her feet. "
    "Rūpāsakti is bhakti.", edge=MAROON, bw=38, bs=6.6, lw=1.8)
banner(ax, "Both are tādātmya; in the sādhana-avasthā bhakti begins from one chosen rūpa",
       y=2, h=9, size=6.6)
save(fig, "fig1_tadatmya.png")

# 2 · the ḍamaru
fig, ax = canvas(4.2)
title(ax, "The string of the ḍamaru: the sandhi joins both sides")
ax.add_patch(Polygon([[18, 88], [18, 62], [44, 75]], closed=True, fc=SAND, ec=TEAL, lw=1.4))
ax.add_patch(Polygon([[82, 88], [82, 62], [56, 75]], closed=True, fc=SAND, ec=TEAL, lw=1.4))
ax.text(23, 75, "adhibhūta", ha="left", va="center", fontsize=8, weight="bold", color=TEAL)
ax.text(77, 75, "adhidaiva", ha="right", va="center", fontsize=8, weight="bold", color=TEAL)
ax.plot([44, 56], [75, 75], color=MAROON, lw=2.2)
ax.plot([50, 50], [75, 63], color=MAROON, lw=1.2)
ax.plot(50, 62, "o", color=MAROON, ms=5)
ax.text(50, 58.5, "adhyātma: the string in the middle,\nthe \"connecting link\"",
        ha="center", va="top", fontsize=7, color=MAROON, weight="bold")
cols = [("", 4), ("pūrvarūpa", 20), ("sandhi", 42), ("uttararūpa", 64), ("sandhāna", 84)]
rows = [("adhilokam", "bhūḥ, this loka", "bhuvaḥ, antarikṣa", "suvaḥ, that loka", "ākāśa"),
        ("adhiprajam", "the mother", "the prajā", "the father", "prajanana"),
        ("adhividyam", "the ācārya", "vidyā", "the antevāsin", "pravacana")]
y0 = 40
for name, x in cols[1:]:
    ax.text(x + 7, y0, name, ha="center", va="center", fontsize=7.4, weight="bold",
            color=MAROON if name == "sandhi" else TEAL)
for r, row in enumerate(rows):
    y = y0 - 8 - r * 8
    ax.add_patch(FancyBboxPatch((3, y - 3.2), 94, 6.4, boxstyle="round,pad=0.012",
                                fc=SAND if r % 2 == 0 else PALE, ec="none"))
    ax.text(5, y, row[0], ha="left", va="center", fontsize=6.8, weight="bold", color=INK)
    for (name, x), cell in zip(cols[1:], row[1:]):
        ax.text(x + 7, y, cell, ha="center", va="center", fontsize=6.6, color=INK)
ax.text(50, 6, "Taittirīya Upaniṣad 1.3 and 1.5: the five saṁhitās, told in the ācārya's "
        "\"convocation address\"", ha="center", va="center", fontsize=6.5, color=GREY,
        style="italic")
save(fig, "fig2_damaru.png")

# 3 · four kinds of siddhānta
fig, ax = canvas(4.0)
title(ax, "Siddhānta, \"conclusion\": four kinds (the speaker's chart)")
box(ax, 38, 79, 24, 9, "siddhānta", None, edge=TEAL, hs=8.5)
items = [("sarvatantra", "applicable to everyone; \"for all the time\""),
         ("pratitantra", "acceptable to both of the two who are talking"),
         ("adhikaraṇa", "\"not my siddhānta, your siddhānta, but still some siddhānta\""),
         ("abhyupagama", "\"proceed by accepting it\", presuming; ad hoc")]
for i, (h, b) in enumerate(items):
    x = 3 + i * 24.5
    arrow(ax, 50, 79, x + 11, 66.5)
    box(ax, x, 36, 22, 30, h, b, edge=TEAL, bw=19, hs=8, bs=6.7)
ax.text(50, 31.5, "Glosses as the speaker gives them; the ASR garbles the names of the middle two.",
        ha="center", va="center", fontsize=6.3, color=GREY, style="italic")
box(ax, 3, 13, 94, 14, None,
    "Sva-siddhānta-viniścaya: \"our own siddhānta\" can be said only to our own people, not to a "
    "pūrvapakṣin, who would hear \"your siddhānta\".", edge=MAROON, bw=95, bs=7, lw=1.8, fill=PALE)
banner(ax, "So the Siddhāntamuktāvalī speaks to the puṣṭimārgī: \"iti me matiḥ\"", y=1, h=8)
save(fig, "fig3_siddhanta.png")

# 4 · ekavākyatā
fig, ax = canvas(4.2)
title(ax, "Ekavākyatā: a hermeneutical principle")
lines = ["1. svārthabodhe samāptānām", "2. aṅgāṅgitvādyapekṣayā",
         "3. vākyānām ekavākyatvaṁ", "4. punaḥ saṁhatya jāyate ||"]
box(ax, 3, 44, 40, 46, "On the speaker's chart", None, edge=TEAL)
for i, l in enumerate(lines):
    ax.text(6, 79 - i * 6.5, l, ha="left", va="top", fontsize=7, style="italic", color=INK)
ax.text(23, 56, wrap("Sentences complete in their own meaning combine again, part to whole, "
                       "into one mahāvākya.", 38),
        ha="center", va="top", fontsize=6.4, color=GREY)
box(ax, 55, 76, 34, 13, "Union law", "defence, army, income tax", edge=MAROON, bw=30, lw=1.8)
states = ["Mahārāṣṭra", "Gujarāt", "Rājasthān"]
for i, s in enumerate(states):
    x = 48 + i * 17
    box(ax, x, 49, 15, 14, s, "own laws,\npolice", edge=TEAL, bw=14, hs=7, bs=6.2, gap=3.6)
    arrow(ax, x + 7.5, 63, 72, 76)
ax.text(72, 46, "no state may raise its own army", ha="center", va="top", fontsize=6.5,
        color=GREY, style="italic")
box(ax, 3, 14, 94, 26, None,
    "Each grantha of the Ṣoḍaśagrantha has a true meaning of its own (śaraṇāgati, samarpaṇa, "
    "sevā, bhakti, as the great commentators explain). Bound later into a prakaraṇa, those "
    "conveyed meanings must combine again into one meaning that none of them contradicts, as "
    "state law must fit the union law. Mahāprabhuji's rule for the Bhāgavata: śāstra, skandha, "
    "prakaraṇa, adhyāya, vākya, pada, akṣara, one meaning sevenfold, avirodhena.",
    edge=TEAL, bw=92, bs=6.6, fill=PALE)
banner(ax, "Without this the ekavākyatā of the whole prakaraṇa would break", y=2, h=8)
save(fig, "fig4_ekavakyata.png")

# 5 · tarka and pramāṇa
fig, ax = canvas(4.0)
title(ax, "Avirodha in our understanding, viruddha dharmas in Brahman")
box(ax, 3, 30, 44, 58, "Tarka-buddhi",
    "If it is an animal it is not a fish; if a fish, not an animal. If it is a bird it is not "
    "an animal.\n\nIf it moves it is not still; if far, not near.\n\nRuns on Aristotle's laws, "
    "only by avirodha. The buddhi cannot work without it, but the tattva is not subject to it.",
    edge=TEAL, bw=40)
box(ax, 53, 30, 44, 58, "Pramāṇa",
    "\"It is, brother; what will you do about it?\" (siddhasya gatiś cintanīyā)\n\n"
    "The bat: part mouse, part bird. The whale: animal and fish. Unique, not a jāti.\n\n"
    "Tad ejati tan naijati, tad dūre tad v antike: Brahman, the \"surreal\", above real and "
    "unreal.", edge=MAROON, bw=40, lw=1.8)
ax.text(50, 24, wrap("Śaṅkara: a fortress the flatterers and hired soldiers of logic cannot enter",
                     90), ha="center", va="center", fontsize=6.8, color=GREY, style="italic")
banner(ax, "Puṣṭi, maryādā, pravāha and carṣaṇī stay in mutual virodha; erase it and "
       "Bhagavān's viruddha-dharmāśrayatā is lost", y=3, h=14)
save(fig, "fig5_tarka_pramana.png")

# 6 · mārgabheda tree
fig, ax = canvas(4.6)
title(ax, "Mārgabheda: the speaker's hypothesis for the Puṣṭipravāhamaryādā")


def node(x, y, s, edge=TEAL, w=13, size=7.2, bold=True):
    ax.add_patch(FancyBboxPatch((x - w / 2, y - 2.6), w, 5.2, boxstyle="round,pad=0.012",
                                fc=SAND, ec=edge, lw=1.6 if edge == MAROON else 1.0))
    ax.text(x, y, s, ha="center", va="center", fontsize=size, color=INK,
            weight="bold" if bold else "normal")


def link(x1, y1, x2, y2):
    ax.plot([x1, x1, x2, x2], [y1 - 2.6, (y1 + y2) / 2, (y1 + y2) / 2, y2 + 2.6],
            color=GREY, lw=0.9)


node(50, 88, "mārgabheda", w=16)
node(30, 76, "daivī")
node(80, 76, "āsurī")
link(50, 88, 30, 76)
link(50, 88, 80, 76)
subs = {"puṣṭi": (16, MAROON), "maryādā": (46, TEAL), "pravāhī": (76, TEAL)}
node(16, 64, "puṣṭi", edge=MAROON)
node(44, 64, "maryādā")
node(72, 64, "pravāhī")
node(92, 64, "carṣaṇī", w=12)
ax.text(92, 59, "saṅkīrṇa", ha="center", va="top", fontsize=6.6, color=GREY, style="italic")
link(30, 76, 16, 64)
link(30, 76, 44, 64)
link(80, 76, 72, 64)
link(80, 76, 92, 64)
for cx, edge in ((16, MAROON), (44, TEAL), (72, TEAL)):
    node(cx - 6, 50, "śuddha", edge=edge, w=10, size=6.6)
    node(cx + 6, 50, "miśra", edge=edge, w=10, size=6.6)
    link(cx, 64, cx - 6, 50)
    link(cx, 64, cx + 6, 50)
    for j, leaf in enumerate(("puṣṭi", "maryādā", "pravāha")):
        lx = cx + 6 + (j - 1) * 7.9
        node(lx, 36, leaf, edge=edge, w=7.0, size=5.5, bold=False)
        link(cx + 6, 50, lx, 36)
ax.text(50, 27, "Gītā 16.6: dvau bhūtasargau; 16.5: daivī for vimokṣa, āsurī for nibandha",
        ha="center", va="center", fontsize=6.6, color=GREY, style="italic")
box(ax, 3, 12, 94, 11, None,
    "In the Ṣoḍaśagrantha, \"maryādā\" is the maryādā within puṣṭi, not the maryādā jīva; "
    "\"pravāha\" is the daivī pravāhī, not the āsurī pravāha-mārga.", edge=MAROON, bw=84,
    bs=6.8, fill=PALE, lw=1.6)
banner(ax, "Bheda in līlā, not in svarūpa: the maker and the made are both Bhagavān", y=1, h=8)
save(fig, "fig6_margabheda.png")

# 7 · three āsaktis
fig, ax = canvas(4.2)
title(ax, "Svarūpa, guṇa, kriyā: the same factor in every mārga")
colh = [("puṣṭi element", MAROON), ("maryādā element", TEAL), ("pravāha element", TEAL)]
rowh = ["in puṣṭi", "in maryādā", "in pravāha"]
cells = [("svarūpāsakta", "sneha"), ("guṇāsakta", "jñāna"), ("kriyāsakta", "kriyā")]
for j, (h, c) in enumerate(colh):
    ax.text(35 + j * 23.5, 86, h, ha="center", va="center", fontsize=7.6, weight="bold", color=c)
for i, r in enumerate(rowh):
    y = 72 - i * 15
    ax.text(3, y + 5.5, r, ha="left", va="center", fontsize=7.6, weight="bold", color=TEAL)
    for j, (a, b) in enumerate(cells):
        x = 24.5 + j * 23.5
        edge = MAROON if j == 0 else TEAL
        ax.add_patch(FancyBboxPatch((x, y), 21, 11, boxstyle="round,pad=0.012", fc=SAND,
                                    ec=edge, lw=1.6 if j == 0 else 1.0))
        ax.text(x + 10.5, y + 8, a, ha="center", va="top", fontsize=7, weight="bold", color=INK)
        ax.text(x + 10.5, y + 3.6, b, ha="center", va="top", fontsize=6.5, color=GREY)
box(ax, 3, 14, 94, 21, None,
    "Puṣṭyā vimiśrāḥ sarvajñāḥ pravāheṇa kriyāratāḥ | maryādayā guṇajñās te śuddhāḥ "
    "premṇātidurlabhāḥ (Puṣṭipravāhamaryādā 15cd–16ab).\nNot metaphysics but common sense: "
    "students, a film's three friends, the engineer daughter-in-law at the griddle, the "
    "Pañcatantra monkey who struck the fly with a sword.", edge=TEAL, bw=92, bs=6.6, fill=PALE)
banner(ax, "Puṣṭi-maryādā and maryādā-puṣṭi differ as greenish blue from bluish green", y=2, h=8)
save(fig, "fig7_asakti_grid.png")

# 8 · Gaṅgā simile and the Vivṛti
fig, ax = canvas(4.6)
title(ax, "Verses 12–16: the bank of the Gaṅgā and the Vivṛti's steps")
ax.add_patch(FancyBboxPatch((3, 17), 10, 71, boxstyle="round,pad=0.012", fc="#9FB8BE",
                            ec=TEAL, lw=1.0))
ax.text(8, 52, "Gaṅgā", rotation=90, ha="center", va="center", fontsize=8.5, color="white",
        weight="bold")
box(ax, 16, 66, 30, 22, "On the bank",
    "the jñānī sees the devatā there; so he sees Kṛṣṇa, the Parabrahman, in himself",
    edge=MAROON, bw=27, hs=8, bs=6.6, lw=1.8)
box(ax, 16, 17, 30, 45, "Far from the bank",
    "the saṁsārī who does bhajana on the guru's word alone lacks the water he needs: "
    "duḥkhabhāk. With aṅgīkāra he does not give up bhajana; without it, the bhajana done is not "
    "wasted but bears fruit in another birth.", edge=TEAL, bw=27, hs=8, bs=6.4)
steps = ["sieve held to the sky: the jīva, akṣarātmaka, seems small (avidyā, upādhi)",
         "guru and upadeśa in whatever way Prabhu wills the jīva's uddhāra",
         "upādhi destroyed: brahmātmakatva known in anubhava",
         "yogyatā for the Puruṣottama's āvirbhāva",
         "he sees him within, in ātmānanda: \"na tadatiriktam apekṣate\""]
for i, s in enumerate(steps):
    y = 80 - i * 14
    last = i == len(steps) - 1
    box(ax, 52, y, 45, 10.5, None, s, edge=MAROON if last else TEAL, bw=46, bs=6.4,
        lw=1.8 if last else 1.0)
    if i:
        arrow(ax, 74.5, y + 14, 74.5, y + 10.8)
banner(ax, "Vimuktaḥ sarvalokataḥ is a requirement of bhakti, not the nature of the tattva: "
       "Brahman is worshipped as Kṛṣṇa", y=1, h=12)
save(fig, "fig8_ganga_simile.png")
print("done")
