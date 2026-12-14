#!/usr/bin/env python3
"""Figures for Siddhāntamuktāvalī Lecture 5 (2026-10-29). Writes build/figs05/*.png."""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Ellipse, FancyArrowPatch, FancyBboxPatch

plt.rcParams["font.family"] = "DejaVu Sans"

MAROON = "#7B2D26"
OCHRE = "#C46210"
TEAL = "#2C4A52"
SAND = "#F5EDE0"
PALE = "#FBF7F0"
GREY = "#8A8078"
INK = "#2B2320"

OUT = Path(__file__).resolve().parent / "figs05"
OUT.mkdir(exist_ok=True)


def canvas(h=4.6):
    fig, ax = plt.subplots(figsize=(6.2, h), dpi=200)
    fig.patch.set_facecolor(PALE)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis("off")
    return fig, ax


def title(ax, text, y=96.5):
    ax.text(50, y, text, ha="center", va="top", fontsize=12, color=INK, fontweight="bold")


def box(ax, x, y, w, h, head, body="", edge=TEAL, fill=SAND, lw=1.2, hsize=8.6, bsize=6.8, hcol=None):
    ax.add_patch(
        FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.012", fc=fill, ec=edge, lw=lw)
    )
    ax.text(x + w / 2, y + h - 1.8, head, ha="center", va="top", fontsize=hsize,
            color=hcol or edge, fontweight="bold")
    if body:
        nh = head.count("\n") + 1
        ax.text(x + w / 2, y + h - 2.0 - 4.2 * nh, body, ha="center", va="top",
                fontsize=bsize, color=INK, linespacing=1.35)


def arrow(ax, x1, y1, x2, y2, col=OCHRE, lw=1.4, style="-|>"):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle=style, mutation_scale=10,
                                 color=col, lw=lw))


def footer(ax, text, y=2, h=10, col=OCHRE):
    ax.add_patch(FancyBboxPatch((2, y), 96, h, boxstyle="round,pad=0.012", fc=col, ec=col))
    ax.text(50, y + h / 2, text, ha="center", va="center", fontsize=6.6, color="white",
            linespacing=1.3)


def save(fig, name):
    fig.savefig(OUT / name, dpi=200, bbox_inches="tight", pad_inches=0.12,
                facecolor=fig.get_facecolor())
    plt.close(fig)


# 1 ─ two senses of āvirbhāva and tirobhāva
def fig1():
    fig, ax = canvas(4.9)
    title(ax, "Āvirbhāva and tirobhāva: two senses each")
    box(ax, 3, 60, 45, 28, "Āvirbhāva",
        "objectively: arthakriyākāritā —\nthe thing does its function\n"
        "subjectively: anubhavayogyatā —\nit can be experienced", edge=MAROON)
    box(ax, 52, 60, 45, 28, "Tirobhāva",
        "objectively: artha-kriyā-akāritā —\nit does not show its function\n"
        "subjectively: anubhava-ayogyatā —\nit cannot be experienced")
    ax.text(50, 56, "Three possibilities for each word", ha="center", va="top", fontsize=8.6,
            color=TEAL, fontweight="bold")
    cells = [
        ("functions and\nis experienced", "a car that runs\n(chalti kā nām gāḍī)"),
        ("functions but is\nnot experienced", "the worldwide network;\nkāla, karma, svabhāva"),
        ("does not function but\ncan be experienced", "the car standing still:\n\"a box\""),
    ]
    for i, (h, b) in enumerate(cells):
        box(ax, 3 + i * 32, 21, 30, 30, h, b, edge=MAROON if i == 1 else TEAL, hsize=7.6, bsize=6.8)
    footer(ax, "Kāla, karma and svabhāva work without being experienced, so they stay disputed —\n"
               "\"time is an illusion\", say some scientists; yet every clock is only a function, a kriyā", y=2, h=13)
    save(fig, "fig1_avirbhava_two_senses.png")


# 2 ─ akṣara as dharma and dhāma
def fig2():
    fig, ax = canvas(4.6)
    title(ax, "Akṣara brahma: Puruṣottama's dharma and dhāma")
    box(ax, 3, 46, 45, 40, "The model: gravitation",
        "gravitational force is an attribute\nof matter (dharma)\n\n"
        "and every piece of matter stays\nin the gravitational field (dhāma)")
    box(ax, 52, 46, 45, 40, "Mahāprabhuji's reversal",
        "Śaṅkara: akṣara is the parabrahma,\nsaguṇa forms are māyika\n\n"
        "Vallabha: Kṛṣṇa is Puruṣottama;\nakṣara is his attribute and abode,\nwith him at its centre",
        edge=MAROON)
    box(ax, 3, 17, 94, 24, "Not coined but explained: Gītā 8.3–4",
        "akṣaraṁ brahma paramam · svabhāvo 'dhyātmam ucyate · visargaḥ karmasaṁjñitaḥ\n"
        "adhibhūtaṁ kṣaro bhāvaḥ · puruṣaś cādhidaivatam", edge=TEAL, bsize=7.0)
    footer(ax, "Mahāprabhuji's categories are scriptural, not hypothetical.\nA definition shows only possibility; doubt about a scriptural word\n"
               "does not make it undefined — vyākhyāna gives specific understanding", y=1, h=14)
    save(fig, "fig2_akshara_dharma_dhama.png")


# 3 ─ three dimensions
def fig3():
    fig, ax = canvas(4.9)
    title(ax, "Three dimensions of every reality")
    heads = ["ādhibhautika\n(kriyā)", "ādhyātmika\n(buddhi)", "ādhidaivika\n(bhāva)"]
    rows = [
        ("Puṣṭi sevā", ["waking, bathing,\nbhoga, śṛṅgāra", "māhātmyajñāna", "sneha, bhāva"]),
        ("Jñāna", ["śravaṇa", "manana", "nididhyāsana"]),
        ("A clock", ["dial and body", "mechanism", "cell or key that\ncontrols"]),
        ("Karma", ["the act", "buddhi of following\nthe śāstra", "the fruit hoped for;\nadṛṣṭa until it comes"]),
        ("The jagat", ["arising, staying,\nending", "karma, svabhāva,\nkāla", "Brahmā, Viṣṇu,\nŚiva"]),
    ]
    x0, cw = 22, 25.3
    for j, h in enumerate(heads):
        ax.text(x0 + j * cw + cw / 2, 88, h, ha="center", va="top", fontsize=8.0,
                color=MAROON if j == 2 else TEAL, fontweight="bold")
    for i, (lab, cells) in enumerate(rows):
        y = 69 - i * 13
        ax.text(3, y + 5.5, lab, ha="left", va="center", fontsize=7.8, color=INK, fontweight="bold")
        for j, c in enumerate(cells):
            ax.add_patch(FancyBboxPatch((x0 + j * cw + 0.8, y), cw - 1.6, 11, boxstyle="round,pad=0.012",
                                        fc=SAND, ec=MAROON if j == 2 else TEAL, lw=0.9))
            ax.text(x0 + j * cw + cw / 2, y + 9.6, c, ha="center", va="top", fontsize=6.6, color=INK,
                    linespacing=1.25)
    footer(ax, "\"Every action creates reaction\": a slap reddens the cheek at once, a dhārmika act's fruit\n"
               "is delayed (adṛṣṭa) — except very fierce puṇya or pāpa, which bear fruit here\n"
               "in three years, three months, three fortnights or three days",
           y=0, h=14)
    save(fig, "fig3_three_dimensions.png")


# 4 ─ the ḍamaru
def fig4():
    fig, ax = canvas(4.7)
    title(ax, "The jagat as a ḍamaru")
    ax.add_patch(Ellipse((18, 60), 13, 34, fc=SAND, ec=TEAL, lw=1.4))
    ax.add_patch(Ellipse((82, 60), 13, 34, fc=SAND, ec=TEAL, lw=1.4))
    for y1, y2 in ((77, 43), (43, 77)):
        ax.plot([18, 82], [y1, y2], color=TEAL, lw=1.0)
    ax.plot([18, 82], [60, 60], color=GREY, lw=0.8, ls=":")
    ax.plot([50, 50], [44, 78], color=OCHRE, lw=1.6)
    ax.add_patch(Ellipse((50, 60), 3, 3, fc=OCHRE, ec=OCHRE))
    ax.text(18, 86, "devatā forms", ha="center", fontsize=8.4, color=TEAL, fontweight="bold")
    ax.text(18, 60, "Brahmā\nViṣṇu\nŚiva", ha="center", va="center", fontsize=7.2, color=INK, linespacing=1.4)
    ax.text(82, 86, "bhautika forms", ha="center", fontsize=8.4, color=TEAL, fontweight="bold")
    ax.text(82, 60, "jagat\narising\nstanding\ndissolving", ha="center", va="center", fontsize=6.8, color=INK,
            linespacing=1.3)
    ax.text(50, 86, "śakti: the unseen bead", ha="center", fontsize=8.4, color=OCHRE, fontweight="bold")
    ax.text(50, 40, "karma · svabhāva · kāla", ha="center", va="top", fontsize=7.4, color=OCHRE)
    box(ax, 3, 15, 45, 18, "Three of everything",
        "three devatās, three effect-forms,\nthree śaktis — each face seems to\nsound by itself", hsize=8.0)
    box(ax, 52, 15, 45, 18, "Akṣara brahma is one",
        "the unity of kāla, karma, svabhāva,\nprakṛti, puruṣa — with Puruṣottama\nat its centre as dharmī and dhāmī",
        edge=MAROON, hsize=8.0)
    footer(ax, "Siddhāntamuktāvalī 10–11: Brahmā, Viṣṇu and Śiva rule kāmacāra in the threefold world;\n"
               "but for the ātmā the niyāmaka is Kṛṣṇa, the paramānanda, seated within", y=1, h=11)
    save(fig, "fig4_damaru.png")


# 5 ─ ātmavāda
def fig5():
    fig, ax = canvas(4.9)
    title(ax, "Ātmavāda in brief (after the speaker's chart)")
    box(ax, 38, 79, 24, 9, "ātmavāda", hsize=8.6)
    nodes = [
        (2, "1 · one", "a single ātmā in all\n(Śaṅkara: the many\nare bhrānti)"),
        (26, "many", "each body has\nits own ātmā"),
        (53, "4 · substance", "the ātmā is a\ndravya (almost\nall schools)"),
        (77, "5 · quality", "the ātmā is a guṇa\n(Cārvāka; today\n\"consciousness\")"),
    ]
    for x, h, b in nodes:
        box(ax, x, 53, 21, 20, h, b, hsize=7.6, bsize=6.2)
        arrow(ax, 50, 79, x + 10.5, 73.5, col=GREY, lw=0.9, style="-")
    for x, h, b in ((2, "2 · vibhu", "all-pervading:\nSāṅkhya, Nyāya,\nVaiśeṣika"),
                    (26, "3 · aṇu", "atomic: Śaivas and\nVaiṣṇavas; one\npuruṣa, many\nindividuals")):
        box(ax, x, 24, 21, 23, h, b, hsize=7.6, bsize=6.2)
        arrow(ax, 36.5, 53, x + 10.5, 47.5, col=GREY, lw=0.9, style="-")
    box(ax, 51, 15, 47, 33, "Mahāprabhuji: ātmani brahmarūpe",
        "the ātmā is of the form of akṣara brahma:\none from akṣara's angle, many from\n"
        "the individual's — particular dots of akṣara\n\nbody: ādhibhautika · ātmā: ādhyātmika\n"
        "Puruṣottama within: ādhidaivika", edge=MAROON, hsize=7.6, bsize=6.2)
    footer(ax, "From the body's angle its adhidevas are Brahmā, Viṣṇu and Śiva;\nfrom the ātmā's angle there is one Puruṣottama",
           y=1, h=10)
    save(fig, "fig5_atmavada.png")


# 6 ─ two approaches
def fig6():
    fig, ax = canvas(4.6)
    title(ax, "Two directions of approach")
    box(ax, 3, 30, 45, 56, "Kṛṣṇavāda → brahma-buddhi",
        "śākhā-arundhatī-nyāya: show the branch\nto find the faint star, then drop the branch\n\n"
        "Kṛṣṇa is one individual, a pointer\nto be dropped at the end\n\n"
        "love stays conditional (sopādhika)\n\n"
        "the temple opened for prosperity;\nnidhis priced by their age —\n\"degradation of Bhagavān\"")
    box(ax, 52, 30, 45, 56, "Brahmavāda → Kṛṣṇa-buddhi",
        "atas tu brahmavādena kṛṣṇe buddhir\nvidhīyatām (Siddhāntamuktāvalī 12ab)\n\n"
        "first presuppose the unity: Kṛṣṇa\nis within you, not among you\n\n"
        "love is unconditional (nirupādhika);\nmāhātmyajñāna only removes the\ncovering of attachment\n\n"
        "Kṛṣṇa-sevā through brahma-sambandha", edge=MAROON)
    arrow(ax, 48.5, 58, 51.5, 58, col=OCHRE)
    footer(ax, "Kṛṣṇa and Brahman are not different; the question is where the approach starts.\n"
               "Sevā should be bhaktyātmikā: māhātmyajñāna-pūrvaka, sudṛḍha, sarvato 'dhika sneha",
           y=4, h=17)
    save(fig, "fig6_two_approaches.png")


# 7 ─ bheda and abheda
def fig7():
    fig, ax = canvas(4.8)
    title(ax, "Abheda within bheda, bheda within abheda")
    # left: cap of abheda over separate lines
    ax.add_patch(Ellipse((25, 76), 34, 9, fc=SAND, ec=TEAL, lw=1.2))
    ax.text(25, 76, "abheda", ha="center", va="center", fontsize=7.6, color=TEAL)
    for x in (12, 21, 29, 38):
        ax.plot([x, x], [71.5, 52], color=TEAL, lw=1.0)
    ax.text(25, 49, "separate many", ha="center", va="top", fontsize=6.8, color=INK)
    # right: point of abheda opening
    ax.add_patch(Ellipse((75, 80), 3, 3, fc=MAROON, ec=MAROON))
    for x in (62, 70, 80, 88):
        ax.plot([75, x], [80, 53], color=MAROON, lw=1.0)
    ax.text(75, 49, "Brahmā · Viṣṇu · Śiva · you", ha="center", va="top", fontsize=6.8, color=INK)
    box(ax, 3, 13, 45, 30, "Abheda within bheda",
        "unity set on the many from above,\nlike a cap: one city over its houses,\n\"humanity\" over human beings\n\n"
        "imposed, not intrinsic; Bhārat Mātā\nthat shuts out Pṛthvī Mātā", hsize=8.0)
    box(ax, 52, 13, 45, 30, "Bheda within abheda: tādātmya",
        "the many come out of the one:\npetals from a lotus bud, continents\nfrom the one earth\n\n"
        "we are akṣara's dhāma and dharma —\nholes of one sky seen through a sieve", edge=MAROON, hsize=8.0)
    footer(ax, "When the upādhi falls away, one sees oneself, the sevya and sevā as brahmātmaka —\n"
               "as one on the Gaṅgā's bank sees the devatā (Siddhāntamuktāvalī 12cd–14ab)", y=0, h=10)
    save(fig, "fig7_bheda_abheda.png")


# 8 ─ anyāśraya
def fig8():
    fig, ax = canvas(4.6)
    title(ax, "When is it anyāśraya?")
    box(ax, 3, 32, 45, 54, "Not anyāśraya",
        "Śiva taken as Kṛṣṇa's veṇu, who calls\nus to him (the vetra is Brahmā)\n\n"
        "Mahādev shrines and Bhūtnāth of\nMathurā, within Vraj's līlā\n\n"
        "Tirupati: tiru = śrī, pati = nātha,\nso Tirupati is Śrīnāth\n\n"
        "the lion, peacock, cow, serpents, parrot,\ndevotees and ten avatāras of the pīṭhikā",
        edge=MAROON)
    box(ax, 52, 32, 45, 54, "Anyāśraya",
        "the veṇu taken as Śiva, apart\nfrom Kṛṣṇa\n\n"
        "leaving Kṛṣṇa to worship Śiva\nas Śiva\n\n"
        "leaving Bhagavān of the pīṭhikā\nto worship Buddha alone\n\n"
        "Bhārat as mother, Africa not:\nbheda produced within tādātmya")
    footer(ax, "\"Seeing\" means understanding, wanting and behaving.\nViṣṇu (the pervasive), Śiva (the auspicious) and Kṛṣṇa are one Brahman's\n"
               "names and functions; the problem is with us — in which form we want him",
           y=6, h=17)
    save(fig, "fig8_anyashraya.png")


if __name__ == "__main__":
    for f in (fig1, fig2, fig3, fig4, fig5, fig6, fig7, fig8):
        f()
    print("written:", sorted(p.name for p in OUT.glob("*.png")))
