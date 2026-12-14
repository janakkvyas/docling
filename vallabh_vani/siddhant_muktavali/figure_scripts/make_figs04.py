#!/usr/bin/env python3
"""Figures for Siddhāntamuktāvalī Lecture 4 (2026-10-22) -> build/figs04/."""

import textwrap
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

plt.rcParams["font.family"] = "DejaVu Sans"
MAROON, OCHRE, TEAL = "#7B2D26", "#C46210", "#2C4A52"
SAND, PALE, GREY, INK = "#F5EDE0", "#FBF7F0", "#8A8078", "#2B2320"
OUT = Path(__file__).resolve().parent / "figs04"
OUT.mkdir(exist_ok=True)
CHECK = []  # (fig name, text artist, x0, x1, y0, y1) in data units


def canvas(h):
    fig, ax = plt.subplots(figsize=(6.2, h))
    fig.patch.set_facecolor(PALE)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis("off")
    CHECK.clear()
    return fig, ax


def reg(t, x0, x1, y0=0, y1=100):
    CHECK.append((t, x0, x1, y0, y1))
    return t


def title(ax, t, sub=None, y=96.5):
    reg(ax.text(50, y, t, ha="center", va="top", fontsize=12, weight="bold", color=INK), 1, 99)
    if sub:
        reg(ax.text(50, y - 5.2, sub, ha="center", va="top", fontsize=7.2, color=GREY, style="italic"), 1, 99)


def box(ax, x, y, w, h, head, body="", edge=TEAL, fill=SAND, hc=None, fs=6.6, hfs=8.4, lw=1.3, gap=4.4):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.012", fc=fill, ec=edge, lw=lw))
    reg(ax.text(x + w / 2, y + h - 1.6, head, ha="center", va="top", fontsize=hfs, weight="bold",
                color=hc or edge), x + 0.5, x + w - 0.5, y, y + h)
    if body:
        reg(ax.text(x + w / 2, y + h - 1.6 - gap, body, ha="center", va="top", fontsize=fs, color=INK,
                    linespacing=1.35), x + 0.5, x + w - 0.5, y + 0.5, y + h)


def arrow(ax, x1, y1, x2, y2, c=OCHRE, lw=1.4):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle="-|>", mutation_scale=10, color=c, lw=lw))


def footer(ax, text, y=2, h=9, c=OCHRE, width=84):
    ax.add_patch(FancyBboxPatch((2, y), 96, h, boxstyle="round,pad=0.012", fc=c, ec=c))
    wrapped = "\n".join(textwrap.wrap(text, width))
    reg(ax.text(50, y + h / 2, wrapped, ha="center", va="center", fontsize=6.7, color="white",
                linespacing=1.35), 2.5, 97.5, y, y + h)


def save(fig, name):
    fig.canvas.draw()
    r = fig.canvas.get_renderer()
    ax = fig.axes[0]
    inv = ax.transData.inverted()
    for t, x0, x1, y0, y1 in CHECK:
        bb = t.get_window_extent(r)
        (a, b), (c, d) = inv.transform([[bb.x0, bb.y0], [bb.x1, bb.y1]])
        if a < x0 - 0.2 or c > x1 + 0.2 or b < y0 - 0.2 or d > y1 + 0.2:
            print(f"OVERFLOW {name}: {t.get_text()[:50]!r} x[{a:.1f},{c:.1f}]/[{x0},{x1}] y[{b:.1f},{d:.1f}]/[{y0},{y1}]")
    fig.savefig(OUT / name, dpi=200, bbox_inches="tight", pad_inches=0.12, facecolor=PALE)
    plt.close(fig)


# 1 — homework: six qualities in verses 1–2
fig, ax = canvas(5.2)
title(ax, "Six qualities in the first two verses", "Siddhāntamuktāvalī 1–2: the homework of the session")
rows = [
    ("kṛṣṇasevā sadā kāryā", "aiśvarya", "fixed: only living can go on always,\nso it rules every work", True),
    ("tataḥ saṁsāraduḥkhasya\nnivṛttiḥ", "vairāgya", "fixed: bites and insults will come;\nnot taking sorrow as sorrow", True),
    ("brahmabodhanam", "jñāna", "fixed: Brahman is the one thing\nwe are not aware of", True),
    ("mānasī sā parā matā", "vīrya ?", "guesses: śrī (Śrīdhar);\nvīrya (Listeners 4 and 5)", False),
    ("cetas tatpravaṇaṁ sevā", "yaśas ?", "guesses: yaśas (Śrīdhar,\nListeners 4 and 5)", False),
    ("tatsiddhyai tanuvittajā", "śrī ?", "guesses: śrī (Listeners 4 and 5);\nvīrya (Devāṁśu)", False),
]
y = 83
for phrase, q, note, fixed in rows:
    edge = MAROON if fixed else GREY
    ax.add_patch(FancyBboxPatch((3, y - 8.5), 34, 8.5, boxstyle="round,pad=0.012", fc=SAND, ec=edge, lw=1.2))
    reg(ax.text(20, y - 4.25, phrase, ha="center", va="center", fontsize=6.8, style="italic", color=INK,
                linespacing=1.2), 3.5, 36.5)
    arrow(ax, 38, y - 4.25, 44, y - 4.25)
    ax.add_patch(FancyBboxPatch((45, y - 8.5), 15, 8.5, boxstyle="round,pad=0.012",
                                fc=MAROON if fixed else PALE, ec=edge, lw=1.2))
    reg(ax.text(52.5, y - 4.25, q, ha="center", va="center", fontsize=8.0, weight="bold",
                color="white" if fixed else GREY), 45.5, 59.5)
    reg(ax.text(63, y - 4.25, note, ha="left", va="center", fontsize=6.4, color=INK, linespacing=1.3), 62, 99)
    y -= 11.4
footer(ax, "The speaker held the result over to the next session. His chart for this date places vīrya at "
           "mānasī sā parā matā, yaśas at cetas tatpravaṇaṁ sevā, and śrī at tatsiddhyai tanuvittajā.", y=1, h=10)
save(fig, "fig1_six_qualities_homework.png")

# 2 — kinds of vidhi
fig, ax = canvas(4.7)
title(ax, "Vidhi: bringing what is not obtained",
      "vidhir atyantam aprāptau niyamaḥ pākṣike sati |\ntatra cānyatra ca prāptau parisaṅkhyeti gīyate")
box(ax, 30, 70, 40, 10, "vidhi = aprāpta-prāpaka", "every imperative statement, by nature", edge=MAROON, hc=MAROON, gap=4.2)
for x in (17, 50, 83):
    arrow(ax, 50, 70, x, 63)
cols = [
    (2, "atyanta aprāpti", "apūrva", "no context for it at all in\nday-to-day life:\n“Worship Bhagavān”;\n“Stand up” to one sitting"),
    (35, "pākṣika aprāpti", "niyama", "obtained in one alternative,\nno compulsion:\n“Keep sitting” (don't stand);\nbhajana parents taught"),
    (68, "tatra-anyatra prāpti", "parisaṅkhyā", "obtained both where it is\nto be done and where not:\ncounted out — “here, yes;\nthere, no”"),
]
for x, a, b, body in cols:
    box(ax, x, 20, 30, 42, a, "", edge=TEAL, hfs=8.0)
    ax.text(x + 15, 54, "↓", ha="center", va="top", fontsize=10, color=OCHRE)
    reg(ax.text(x + 15, 47.5, b, ha="center", va="top", fontsize=9.0, weight="bold", color=MAROON), x, x + 30)
    reg(ax.text(x + 15, 41, body, ha="center", va="top", fontsize=6.4, color=INK, linespacing=1.35), x + 0.5, x + 29.5, 20, 62)
footer(ax, "Food, sleep, fear and coupling come by default and need no vidhi; dharma comes from the niyama of "
           "the śāstra. The three kinds divide further into some twenty-nine to forty.", y=2, h=13)
save(fig, "fig2_kinds_of_vidhi.png")

# 3 — rule, exception, restoration
fig, ax = canvas(5.2)
title(ax, "Rule, exception, restoration", "utsarga · apavāda · pratiprasava")
cols = [
    (2, "utsarga: rule", "pravāha · ādhibhautika", "what is “by default”,\nthe current scenario;\nthe notified area", TEAL),
    (35, "apavāda: exception", "maryādā · ādhyātmika", "suspends, does not cancel;\ndenotifies an area;\nthe śāstra's interference", TEAL),
    (68, "pratiprasava", "puṣṭi · ādhidaivika", "the exception of the\nexception: what was\nsuspended is restored", MAROON),
]
for x, h, sub, body, c in cols:
    box(ax, x, 60, 30, 26, h, "", edge=c, lw=1.8 if c == MAROON else 1.3, hfs=8.0)
    reg(ax.text(x + 15, 79.5, sub, ha="center", va="top", fontsize=6.6, style="italic", color=GREY), x + 0.5, x + 29.5)
    reg(ax.text(x + 15, 74, body, ha="center", va="top", fontsize=6.4, color=INK, linespacing=1.35), x + 0.5, x + 29.5, 60, 86)
arrow(ax, 32.2, 73, 34.8, 73)
arrow(ax, 65.2, 73, 67.8, 73)
box(ax, 2, 22, 46, 34, "Bhāgavata 11.20.7–8, as read",
    "jñāna to the virakta: vairāgya\nborn of fault-finding is sobered\nkarma to the desirous: kāma made\ndharma by vidhi (the child's mouth)\nbhakti to one neither weary nor too\nattached: it restores what was cancelled",
    edge=TEAL, fs=6.3, hfs=8.0)
box(ax, 52, 22, 46, 34, "Installing Puruṣottama",
    "our habit of wanting clings\nto the perishable; the imperishable\ncan be understood, not wanted\nPuruṣottama moves to and fro;\nwe cannot, “all of a sudden”:\ninstall him in the wanting itself",
    edge=MAROON, fs=6.3, hfs=8.0)
footer(ax, "Restoration is not turning back to pravāha: Dvivedī's nails are no longer for tearing but are grown "
           "and groomed for beauty. Prema for the perishable is the root of sorrow, prema for the imperishable "
           "is not.", y=2, h=15)
save(fig, "fig3_rule_exception_restoration.png")

# 4 — three forms, three eyes
fig, ax = canvas(5.0)
title(ax, "Three in one", "without the tādātmya of the three, sneha cannot be true")
heads = ["ādhibhautika", "ādhyātmika", "ādhidaivika"]
rowsd = [
    ("Brahman", ["the jagat (kṣara)", "Akṣara Brahman", "Puruṣottama"]),
    ("the Gaṅgā", ["water, jalarūpā", "tīrtha, tīrtharūpā", "Gaṅgā Devī"]),
    ("the path", ["pravāha", "maryādā", "puṣṭi"]),
    ("met through", ["avidyā", "vidyā", "puṣṭi"]),
    ("seen with", ["eye of skin", "eye of knowledge", "eye of bhāva"]),
]
xs = [24, 49, 74]
for i, h in enumerate(heads):
    c = MAROON if i == 2 else TEAL
    ax.add_patch(FancyBboxPatch((xs[i], 78), 23, 7, boxstyle="round,pad=0.012", fc=c, ec=c))
    reg(ax.text(xs[i] + 11.5, 81.5, h, ha="center", va="center", fontsize=8.0, color="white", weight="bold"), xs[i], xs[i] + 23)
y = 76
for lab, cells in rowsd:
    reg(ax.text(3, y - 4, lab, ha="left", va="center", fontsize=7.2, weight="bold", color=TEAL), 2, 23)
    for j, cell in enumerate(cells):
        ax.add_patch(FancyBboxPatch((xs[j], y - 7.5), 23, 7, boxstyle="round,pad=0.012", fc=SAND,
                                    ec=MAROON if j == 2 else GREY, lw=1.0))
        reg(ax.text(xs[j] + 11.5, y - 4, cell, ha="center", va="center", fontsize=6.6, color=INK), xs[j], xs[j] + 23)
    y -= 9.2
footer(ax, "Like the Rajdhani's compartments, distinct yet with passages between them: Bhagavān can come to us. "
           "The ādhyātmika is the buffer between the two ends. Akṣara Brahman is gaṇitānandaka only in its "
           "sarvarūpa form.", y=3, h=16)
save(fig, "fig4_three_forms_three_eyes.png")

# 5 — rival views
fig, ax = canvas(5.2)
title(ax, "The rival views of the jagat (verse 4)", "aparaṁ tatra pūrvasmin vādino bahudhā jaguḥ")
views = [
    (2, "māyika", "the akṣara\nbecome world\nis an illusion\nof māyā"),
    (21.6, "saguṇa", "the dharmī\nimperishable,\nits qualities\nperishing"),
    (41.2, "kārya", "Īśvara's effect\n(Naiyāyika),\npieced from\natoms"),
    (60.8, "svatantra", "never otherwise\nthan it is;\nalways arising\nand perishing"),
    (80.4, "ca", "“et cetera”:\nthe views\noutside\nthe Veda"),
]
for x, h, b in views:
    box(ax, x, 52, 17.6, 30, h, b, edge=TEAL, fs=6.2, gap=5, hfs=8.0)
reg(ax.text(50, 47, "what saṁyoga joins comes apart: nuts and bolts loosen, a weld does not", ha="center",
            va="center", fontsize=6.6, color=GREY, style="italic"), 1, 99)
arrow(ax, 50, 44.5, 50, 39.5)
box(ax, 8, 15, 84, 24, "Siddhāntamuktāvalī 5: tad evaitat prakāreṇa bhavati",
    "none is refuted separately; stating the śruti sets them aside:\n“sa haitāvān āsa” · “sarvaṁ khalv idaṁ brahma tajjalān”\ntaj-ja, tal-la, tad-an: born in it, dissolving in it, living in it",
    edge=MAROON, hfs=7.8, fs=6.5, lw=1.8)
footer(ax, "The views concern the pūrva form: the Akṣara Brahman manifest as the prapañca.", y=2, h=9)
save(fig, "fig5_rival_views.png")

# 6 — idam and tad
fig, ax = canvas(4.9)
title(ax, "Idam and tad", "idamas tu sannikṛṣṭe samīpataravarti caitado rūpam |\nadasas tu viprakṛṣṭe tad iti parokṣe vijānīyāt")
degrees = [
    ("etad", "closer: in hand\neṣa mama hastaḥ", 2),
    ("idam", "near, related to you\nidaṁ lekhanakāryam", 27),
    ("adas", "seen far off\nasau", 52),
    ("tad", "out of sight\nparokṣa", 77),
]
for name, gloss, x in degrees:
    c = MAROON if name == "tad" else TEAL
    box(ax, x, 59, 21, 20, name, gloss, edge=c, hfs=9.0, fs=6.3, gap=5)
for x in (23.2, 48.2, 73.2):
    arrow(ax, x, 69, x + 3.6, 69)
reg(ax.text(50, 54, "English has two (this, that); Sanskrit three degrees of “this”, one of “that”", ha="center",
            fontsize=6.6, color=GREY, style="italic"), 1, 99)
box(ax, 2, 17, 46, 32, "The śruti identifies",
    "“sa haitāvān āsa”: he became all this\n“sarvaṁ khalv idam”: the seen idam\nis the unseen tad\nprema is for the idam, which is kṣara;\nit needs tad and idam as one",
    edge=TEAL, fs=6.3, hfs=8.0)
box(ax, 52, 17, 46, 32, "Kṛṣṇa's own words",
    "“vedaiś ca sarvair aham eva vedyaḥ”\n(Gītā 15.15)\n“māṁ vidhatte 'bhidhatte māṁ\nvikalpyāpohyate hy aham” (11.21.43)\ncut the akṣara off: these fail",
    edge=MAROON, fs=6.3, lw=1.8, hfs=8.0)
footer(ax, "Differences made for stuti are bhāva, not reality: Lakṣmaṇa knew only Sītā's anklets; the Kṛṣṇa of "
           "Braj, Mathurā and Dvārakā is one.", y=2, h=11)
save(fig, "fig6_idam_tad.png")

# 7 — the Gaṅgā example
fig, ax = canvas(5.2)
title(ax, "The Gaṅgā example (verses 5–9)", "yathā jalaṁ tathā sarvaṁ yathā śaktā tathā bṛhat |\nyathā devī tathā kṛṣṇaḥ")
gcols = [
    (2, "the water", "ādhibhautika\neye of skin", "rises with rain, shrinks\nin the sun; fit for every\nuse: farming, washing", "= the jagat", TEAL),
    (35, "the tīrtha", "ādhyātmika\neye of knowledge", "to the eye no different\nfrom water drawn in a\nvessel; gives bhukti and\nmukti by bath and pūjā\nunder the maryādā rule", "= the akṣara", TEAL),
    (68, "the Devī", "ādhidaivika\neye of bhāva", "seen only by bhakti in its\noverflow, by one who does\nnot separate her from\nthe flow; even at home", "= Kṛṣṇa", MAROON),
]
for x, h, sub, body, eq, c in gcols:
    box(ax, x, 40, 30, 44, h, "", edge=c, lw=1.8 if c == MAROON else 1.3, hfs=8.4)
    reg(ax.text(x + 15, 78, sub, ha="center", va="top", fontsize=6.4, style="italic", color=GREY, linespacing=1.25), x + 0.5, x + 29.5)
    reg(ax.text(x + 15, 70, body, ha="center", va="top", fontsize=6.3, color=INK, linespacing=1.35), x + 0.5, x + 29.5, 46, 84)
    reg(ax.text(x + 15, 44, eq, ha="center", va="center", fontsize=8.2, weight="bold", color=c), x, x + 30)
box(ax, 2, 13, 96, 23, "Seeing the Devī changes the water",
    "prākāmya: the water itself becomes most desirable, above svarga and apavarga,\n"
    "so the kṣara world is no longer thrown away as “only kṣara”; for those who do not\n"
    "see her, the conviction that she is there brings forth the anubhāva",
    edge=MAROON, fs=6.4, hfs=8.0)
footer(ax, "An apavāda of the apavāda: “man caṅgā to kaṭhautī meṁ gaṅgā”; at the bath before sevā the "
           "water is asked, jale 'smin sannidhiṁ kuru.", y=1, h=10)
save(fig, "fig7_ganga_example.png")

# 8 — gaṇitānandaka; understanding vs experience
fig, ax = canvas(5.0)
title(ax, "Gaṇitānandaka, and understanding", "prākṛtāḥ sakalā devā gaṇitānandakaṁ bṛhat |\npūrṇānando hariḥ (Kṛṣṇāśraya 8)")
box(ax, 2, 50, 30, 33, "the suffix -ka", "marks the lesser:\nbālā · bālikā · bālaka\nRāmaka, Śivaka on sale\nin the shop; Rāma, Śiva,\nVāsudeva in sevā", edge=TEAL, fs=6.3, hfs=8.0)
box(ax, 35, 50, 30, 33, "continents, earth", "the continents are\ncounted: gaṇitānanda\nthe earth that holds them\nis not: agaṇitānanda;\nthe ocean her garment", edge=TEAL, fs=6.3, hfs=8.0)
box(ax, 68, 50, 30, 33, "the bṛhat", "gaṇitānandaka only in\nthe form become all, with\nānanda withdrawn; the\nsarva-vilakṣaṇa form is\nBhagavān's abode, his feet", edge=MAROON, fs=6.3, lw=1.8, hfs=8.0)
box(ax, 2, 16, 45, 29, "anubhava: experience", "the lab's instruments experience\nwhat is in the blood;\nthe mother has viśvāsa;\nnot necessary for the adhikārī", edge=GREY, hc=GREY, fs=6.3, hfs=8.0)
box(ax, 53, 16, 45, 29, "understanding, then anubhāva", "we read the report and understand;\nthe child told “this is your father”:\nthe expression becomes manifest;\nunderstanding is necessary", edge=MAROON, fs=6.3, lw=1.8, hfs=8.0)
arrow(ax, 47.8, 30, 52.2, 30)
footer(ax, "The adhikārī of bhakti sees agaṇitānanda in gaṇitānanda, akṣara in kṣara, Puruṣottama in akṣara; "
           "the feet are the akṣara boat across the ocean of becoming, not to be cut off and carried away.", y=1, h=12)
save(fig, "fig8_ganitanandaka_understanding.png")
print(sorted(p.name for p in OUT.glob("*.png")))
