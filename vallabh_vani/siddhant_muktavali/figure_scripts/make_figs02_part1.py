#!/usr/bin/env python3
"""Figures 1-4 for Siddhantamuktavali Lecture 2, Part 1 (2026-10-08)."""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch, Polygon

MAROON = "#7B2D26"
OCHRE = "#C46210"
TEAL = "#2C4A52"
SAND = "#F5EDE0"
PALE = "#FBF7F0"
GREY = "#8A8078"
INK = "#2B2320"

plt.rcParams["font.family"] = "DejaVu Sans"
OUT = Path(__file__).resolve().parent / "figs02"
OUT.mkdir(exist_ok=True)


def canvas(height):
    fig, ax = plt.subplots(figsize=(6.2, height))
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.axis("off")
    fig.subplots_adjust(left=0.01, right=0.99, bottom=0.01, top=0.99)
    fig.patch.set_facecolor(PALE)
    return fig, ax


def box(ax, x, y, w, h, head, body, edge=TEAL, fill=SAND, hsize=8.5, bsize=6.8, lw=1.2, hcolor=None):
    ax.add_patch(
        FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.012", fc=fill, ec=edge, lw=lw)
    )
    if head:
        ax.text(x + w / 2, y + h - 2.2, head, ha="center", va="top", fontsize=hsize,
                fontweight="bold", color=hcolor or edge)
    if body:
        ax.text(x + 2, y + h - (8 if head else 2.5), body, ha="left", va="top",
                fontsize=bsize, color=INK, linespacing=1.35)


def arrow(ax, p, q, color=OCHRE, style="-|>", lw=1.4, rad=0.0):
    ax.add_patch(FancyArrowPatch(p, q, arrowstyle=style, mutation_scale=11, color=color,
                                 lw=lw, connectionstyle=f"arc3,rad={rad}"))


def title(ax, text, sub=None):
    ax.text(50, 98.5, text, ha="center", va="top", fontsize=12, fontweight="bold", color=INK)
    if sub:
        ax.text(50, 93.6, sub, ha="center", va="top", fontsize=7.6, color=GREY, style="italic")


def footer(ax, y, h, text):
    ax.add_patch(FancyBboxPatch((3, y), 94, h, boxstyle="round,pad=0.012", fc=OCHRE, ec=OCHRE))
    ax.text(50, y + h / 2, text, ha="center", va="center", fontsize=7.2, color="white",
            fontweight="bold", linespacing=1.35)


def save(fig, name):
    fig.savefig(OUT / name, dpi=200, bbox_inches="tight", pad_inches=0.12,
                facecolor=fig.get_facecolor())
    plt.close(fig)


# Figure 1 ---------------------------------------------------------------
def fig1():
    fig, ax = canvas(6.4)
    title(ax, "Rūpa Is Mohaka, Nāma Is Mocaka",
          "rūpa-nāma-vibhedena jagat krīḍati yo yataḥ (Śāstrārtha Prakaraṇa 1)")
    # rupa - karma - nama row
    box(ax, 3, 70, 28, 18, "RŪPA (outside)",
        "the form out there; the stimuli\nof the external world")
    box(ax, 69, 70, 28, 18, "NĀMA (within)",
        "the impression we gather of\nthe form in the internal world")
    box(ax, 36, 70, 28, 18, "KARMA = krīḍā", "the interaction going both\nways, like the tide where\nriver and sea meet",
        edge=OCHRE)
    arrow(ax, (31, 82), (36, 82))
    arrow(ax, (64, 82), (69, 82))
    arrow(ax, (69, 75), (64, 75))
    arrow(ax, (36, 75), (31, 75))

    box(ax, 3, 33, 45, 33, "Every rūpa binds (mohaka)",
        "Positively: what is palatable and pleasant.\n"
        "Negatively: what gives pain breeds a\n"
        "prejudice, a grudge (Śiśupāla's dveṣa).\n\n"
        "The bird cleans the crocodile's teeth but\n"
        "will not trust the man who throws it grain;\n"
        "the lion hides from man; the scarecrow\n"
        "keeps birds away. Man shouts \"kill it!\"\n"
        "at any snake, poisonous or not.")
    box(ax, 52, 33, 45, 33, "A better nāma frees (mocaka)",
        "Feed a bird grain every day: one day it\n"
        "eats from your hand. You have created a\n"
        "new nāma in it: \"this man is not\n"
        "dangerous\".\n\n"
        "Romulus Whitaker's snake park in Chennai\n"
        "shows which snakes are harmless and\n"
        "helpful, and frees us from moha for the\n"
        "form of the snake.")
    box(ax, 3, 13, 45, 16, "Negative moha",
        "Bilvamaṅgala climbs to the courtesan on a\n"
        "python, then puts out his eyes: positive\n"
        "moha goes, negative moha is produced.", edge=GREY, hcolor=GREY)
    box(ax, 52, 13, 45, 16, "Reverse the course",
        "Choose a rūpa that frees and a nāma that\n"
        "attracts; not putting out the eyes but\n"
        "improving the impression: kṛṣṇa-sevā.", edge=MAROON, lw=2.0)
    footer(ax, 2, 8, "Mahāprabhuji's remark is a universally applicable principle:\n"
                     "the dīkṣās of śaraṇāgati and samarpaṇa are nāmātmikā: \"Kṛṣṇa is your protector, and you are his\"")
    save(fig, "fig1_rupa_nama.png")


# Figure 2 ---------------------------------------------------------------
def fig2():
    fig, ax = canvas(6.0)
    title(ax, "Sevā as a Full-Time Job: All Sixteen Kalās",
          "brahmabhāvāt tu bhaktānāṁ gṛha eva viśiṣyate (Śāstrārtha Prakaraṇa 51)")
    cols = [("5 mahābhūtas", "earth, water, fire,\nair, space"),
            ("5 prāṇas", "the five vital\nbreaths"),
            ("5 jñānendriyas", "eye, ear, nose,\ntongue, skin"),
            ("1 antaḥkaraṇa", "manas, buddhi,\nahaṅkāra, citta")]
    for i, (h, b) in enumerate(cols):
        box(ax, 3 + i * 24, 68, 22, 18, h, b, hsize=8, bsize=6.8)
    ax.text(50, 64.5, "man: the full extension of consciousness, as the moon has sixteen kalās at the full",
            ha="center", va="top", fontsize=6.8, color=GREY, style="italic")

    box(ax, 3, 30, 45, 29, "Brahmānanda by the path of jñāna",
        "brahmānande praviṣṭānām ātmanaiva\nsukhapramā | saṅghātasya vilīnatvāt\n\n"
        "The aggregate of body and senses\n"
        "dissolves in becoming mukta: only one\n"
        "kalā, the ātmā, is involved.\n"
        "A part-time involvement.", edge=GREY, hcolor=GREY)
    box(ax, 52, 30, 45, 29, "The bhakta serving at home",
        "sarvendriyais tathā cāntaḥkaraṇair\nātmanāpi hi\n\n"
        "All the senses, the inner organs and the\n"
        "ātmā too: all sixteen kalās are involved\n"
        "with Bhagavān. A full-time job, a total\n"
        "involvement.", edge=MAROON, lw=2.0)
    arrow(ax, (48, 44), (52, 44))

    words = [("cetas tat-pravaṇam", "→ citta"), ("mānasī", "→ manas"),
             ("kāryā → kartā", "→ ahaṅkāra, buddhi"), ("tataḥ saṁsāra-…", "→ the body")]
    for i, (a, b) in enumerate(words):
        box(ax, 3 + i * 24, 12, 22, 13, None, None, edge=OCHRE, fill=PALE)
        ax.text(14 + i * 24, 21.5, a, ha="center", va="top", fontsize=7, color=OCHRE, style="italic",
                fontweight="bold")
        ax.text(14 + i * 24, 16.8, b, ha="center", va="top", fontsize=7, color=INK)
    ax.text(50, 28, "how the words of verses 1–2 draw the kalās in", ha="center", va="top",
            fontsize=7, color=OCHRE, fontweight="bold")
    footer(ax, 1, 8, "\"Do sevā\": only a doer can be told to do it; a pillow cannot be told to sit in my lap,\n"
                     "because it has no ahaṅkāra. Kāryā brings the kartā, and the kartā brings ahaṅkāra")
    save(fig, "fig2_sixteen_kalas.png")


# Figure 3 ---------------------------------------------------------------
def fig3():
    fig, ax = canvas(6.0)
    title(ax, "Svabhāva against Saṅkalpa",
          "the root differentiator between motion and action")
    box(ax, 3, 55, 45, 32, "Svabhāvopātta: motion",
        "What goes on by itself: the earth\n"
        "turning; electron, neutron and proton.\n\n"
        "The nāstikas in his sense, those who do\n"
        "not accept the Veda (nāstiko veda-\n"
        "nindakaḥ), hold the world to run by\n"
        "svabhāva, not by anyone's saṅkalpa.", edge=GREY, hcolor=GREY)
    box(ax, 52, 55, 45, 32, "Saṅkalpopātta: action",
        "What is done with self-awareness, by\n"
        "voluntary action.\n\n"
        "All Brahmavādins (Vallabha, Rāmānuja,\n"
        "Madhva, Nimbārka, Caitanya, Śākta,\n"
        "Śaiva) hold the world to come from\n"
        "Brahman's saṅkalpa.", edge=MAROON, lw=2.0)
    box(ax, 3, 27, 45, 23, "The jīva's alibi",
        "Caught in a wrong deed, he says it was\n"
        "his svabhāva, never his saṅkalpa: \"the\n"
        "tongue has no bone, so the abuse\n"
        "slipped out\" (Gujarati saying).", edge=GREY, hcolor=GREY)
    box(ax, 52, 27, 45, 23, "Sevā must be saṅkalpopātta",
        "eko 'haṁ bahu syām: one tattva divided\n"
        "itself into sevya, sevaka and sevā.\n"
        "\"I must respond to the saṅkalpa of the\n"
        "Brahman\": a responding mode.", edge=MAROON, lw=2.0)
    ax.text(50, 71, "vs", ha="center", va="center", fontsize=8, color=OCHRE, fontweight="bold")
    ax.text(50, 38.5, "vs", ha="center", va="center", fontsize=8, color=OCHRE, fontweight="bold")
    box(ax, 3, 11, 45, 12, None, None, edge=TEAL)
    ax.text(25.5, 19.5, "the sevya's saṅkalpa", ha="center", va="top", fontsize=8, color=TEAL, fontweight="bold")
    ax.text(25.5, 15.3, "kṛpā", ha="center", va="top", fontsize=8, color=INK)
    box(ax, 52, 11, 45, 12, None, None, edge=TEAL)
    ax.text(74.5, 19.5, "the sevaka's saṅkalpa", ha="center", va="top", fontsize=8, color=TEAL, fontweight="bold")
    ax.text(74.5, 15.3, "bhakti: sneha preceded by māhātmya-jñāna", ha="center", va="top", fontsize=7, color=INK)
    arrow(ax, (48, 17), (52, 17), style="<|-|>")
    footer(ax, 1, 7, "The crux of the Siddhāntamuktāvalī: do sevā with the saṅkalpa of sneha, of bhakti,\n"
                     "answering the sevya's saṅkalpa of kṛpā")
    save(fig, "fig3_svabhava_sankalpa.png")


# Figure 4 ---------------------------------------------------------------
def fig4():
    fig, ax = canvas(6.6)
    title(ax, "The Triangle of Sevā and Its Kārakas",
          "after the speaker's chart of 2026-10-08 (sections i and ii)")
    # triangle on the left
    A, B, C = (23, 84), (5, 52), (41, 52)
    ax.add_patch(Polygon([A, B, C], closed=True, fc=SAND, ec=MAROON, lw=2.0))
    ax.text(23, 86.5, "sevya", ha="center", va="bottom", fontsize=9, fontweight="bold", color=MAROON)
    ax.text(5, 48.5, "sevā", ha="center", va="top", fontsize=9, fontweight="bold", color=MAROON)
    ax.text(41, 48.5, "sevaka", ha="center", va="top", fontsize=9, fontweight="bold", color=MAROON)
    ax.text(23, 63, "one tattva\ndivided\nin three", ha="center", va="center", fontsize=6.6, color=INK)
    box(ax, 3, 20, 40, 22, "The svātantrya of each angle",
        "sevaka: as kartā (he does the sevā)\n"
        "sevya: as kṛpā (he shows grace)\n"
        "sevā: as action, born of saṅkalpa\n\n"
        "Cut one angle and the triangle breaks.", edge=TEAL, bsize=6.7)

    # karaka table on the right
    rows = [("kṛṣṇa(-sevā)", "karma", "the object: Kṛṣṇa as one's choice"),
            ("kāryā", "kartā", "the only svatantra kāraka"),
            ("tanu-vittajā", "karaṇa", "one's own body and wealth"),
            ("mānasī", "sampradāna", "purpose: that the mind engage"),
            ("citta-pravaṇatā", "adhikaraṇa", "locus: love for Bhagavān")]
    ax.text(71.5, 89, "verse word  →  kāraka", ha="center", va="top", fontsize=8.5,
            fontweight="bold", color=TEAL)
    for i, (w, k, note) in enumerate(rows):
        y = 75 - i * 11.5
        edge = MAROON if k == "kartā" else TEAL
        lw = 2.0 if k == "kartā" else 1.0
        ax.add_patch(FancyBboxPatch((48, y), 49, 9.5, boxstyle="round,pad=0.012", fc=SAND, ec=edge, lw=lw))
        ax.text(50, y + 7.4, w, ha="left", va="top", fontsize=7.2, style="italic", color=INK)
        ax.text(95, y + 7.4, k, ha="right", va="top", fontsize=7.4, fontweight="bold", color=edge)
        ax.text(50, y + 3.6, note, ha="left", va="top", fontsize=6.5, color=GREY)
    ax.text(72.5, 19.5, "\"I am reading a book of Vallabha Vedānta\":\n"
            "only \"I\" is svatantra; book, teacher and class\n"
            "are paratantra in my reading",
            ha="center", va="top", fontsize=6.5, color=INK, style="italic", linespacing=1.35)
    footer(ax, 1, 8, "The kartā's svātantrya is relative: Bhagavān awakens his jñāna, icchā and prayatna.\n"
                     "The journey of sevā runs from karma to the accomplishing of love in the citta")
    save(fig, "fig4_triangle_karakas.png")


if __name__ == "__main__":
    fig1()
    fig2()
    fig3()
    fig4()
    print("written to", OUT)
