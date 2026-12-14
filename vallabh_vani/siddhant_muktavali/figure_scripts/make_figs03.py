#!/usr/bin/env python3
"""Figures for Siddhāntamuktāvalī Lecture 3 (2026-10-15) -> figs03/."""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Circle, Ellipse, FancyArrowPatch, FancyBboxPatch, Wedge

MAROON, OCHRE, TEAL = "#7B2D26", "#C46210", "#2C4A52"
SAND, PALE, GREY, INK = "#F5EDE0", "#FBF7F0", "#8A8078", "#2B2320"
OUT = Path(__file__).resolve().parent / "figs03"
OUT.mkdir(exist_ok=True)
plt.rcParams["font.family"] = "DejaVu Sans"


def canvas(height=4.6, ymin=0):
    fig, ax = plt.subplots(figsize=(6.2, height))
    ax.set_xlim(0, 100)
    ax.set_ylim(ymin, 100)
    ax.axis("off")
    fig.patch.set_facecolor(PALE)
    return fig, ax


def title(ax, text, y=96.5):
    ax.text(50, y, text, ha="center", va="center", fontsize=12, weight="bold", color=INK)


def box(ax, x, y, w, h, header, body="", edge=TEAL, fill=SAND, hs=8.6, bs=6.8, lw=1.4, hcolor=None, gap=4.2):
    ax.add_patch(
        FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.012", fc=fill, ec=edge, lw=lw)
    )
    if header:
        ax.text(x + w / 2, y + h - 2.6, header, ha="center", va="top", fontsize=hs,
                weight="bold", color=hcolor or edge)
    if body:
        ax.text(x + w / 2, y + h - 2.6 - (gap if header else 0), body, ha="center", va="top",
                fontsize=bs, color=INK, linespacing=1.35)


def arrow(ax, x1, y1, x2, y2, color=OCHRE, lw=1.6):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle="-|>", mutation_scale=11,
                                 color=color, lw=lw))


def footer(ax, text, y=1.5, h=9.5, bs=6.9):
    ax.add_patch(FancyBboxPatch((1, y), 98, h, boxstyle="round,pad=0.012", fc=OCHRE, ec=OCHRE))
    ax.text(50, y + h / 2, text, ha="center", va="center", fontsize=bs, color="white",
            linespacing=1.35)


def save(fig, name):
    fig.savefig(OUT / name, dpi=200, bbox_inches="tight", pad_inches=0.12, facecolor=PALE)
    plt.close(fig)


def fig1():
    fig, ax = canvas(5.0)
    title(ax, "Svabhāva and saṅkalpa in sevā")
    box(ax, 2, 60, 46, 31, "Svabhāvaja saṅkalpa",
        "resolves that nature throws up\n"
        "a rumbling stomach: \"go to the toilet\"\n"
        "kāma, krodha, lobha, moha, mada, mātsarya:\n"
        "who resolves to get angry, then gets angry?\n"
        "here we have no control", edge=TEAL)
    box(ax, 52, 60, 46, 31, "Saṅkalpaja svabhāva",
        "nature formed by regular resolves\n"
        "sevā begins by resolve:\nkṛṣṇasevā sadā kāryā\n"
        "(kāryā: \"it ought to be done\")\n"
        "it ripens into mānasī sā parā matā:\n"
        "then it happens by itself", edge=MAROON, lw=2.0)
    rows = [("the breath goes on", "prāṇāyāma"),
            ("sleep comes", "a fixed time for sleep"),
            ("sleep leaves", "getting up at a set hour"),
            ("the earth's gravity holds us", "walking with firm feet")]
    ax.text(25, 55, "by svabhāva", ha="center", va="center", fontsize=8.4, weight="bold", color=TEAL)
    ax.text(75, 55, "by saṅkalpa", ha="center", va="center", fontsize=8.4, weight="bold", color=MAROON)
    for i, (a, b) in enumerate(rows):
        y = 45 - i * 8.5
        box(ax, 8, y, 34, 6.5, "", "", edge=TEAL, fill=SAND, lw=1.0)
        ax.text(25, y + 3.25, a, ha="center", va="center", fontsize=6.9, color=INK)
        box(ax, 58, y, 34, 6.5, "", "", edge=MAROON, fill=SAND, lw=1.0)
        ax.text(75, y + 3.25, b, ha="center", va="center", fontsize=6.9, color=INK)
        arrow(ax, 43, y + 3.25, 57, y + 3.25)
    footer(ax, "Only what is done by saṅkalpa brings a \"sense of achievement\"; a bhakta keeps a little pride\n"
               "but does not keep displaying it (Subodhinī 10.60.29: darpas tu … svalpo mṛgya eva)", y=1, h=10)
    save(fig, "fig1_svabhava_sankalpa.png")


def fig2():
    fig, ax = canvas(4.8)
    title(ax, "Kṛṣṇīkaraṇa and Bhagavadīkaraṇa of the mūrti")
    box(ax, 1, 52, 29, 36, "Matter",
        "metal, stone, cloth,\nwhatever the material\n\nby itself it has no capacity\nto accept sevā",
        edge=GREY, hcolor=GREY)
    box(ax, 35.5, 52, 29, 36, "Kṛṣṇīkaraṇa",
        "Kṛṣṇa's shape is made\nmanifest in it\n\nKṛṣṇa answers each bhāva\nin that form (Gītā 4.11;\nBhāgavata 3.9.11) and can\naccept the sevā", edge=TEAL)
    box(ax, 70, 52, 29, 36, "Bhagavadīkaraṇa",
        "bhajan is done to it\n\naiśvarya, vīrya, yaśas, śrī,\njñāna, vairāgya appear;\nthe rati in us becomes\nbhakti (Gītā 11.53–54)", edge=MAROON, lw=2.0)
    arrow(ax, 30.5, 70, 35, 70)
    arrow(ax, 65, 70, 69.5, 70)
    box(ax, 4, 15, 43, 29, "Pratīka-upāsanā",
        "\"symbolic worship\"\n\nthe image stands for something\nelse, as a symbol", edge=TEAL)
    box(ax, 53, 15, 43, 29, "Mahāprabhuji's Kṛṣṇa-sevā",
        "the mūrti is not a symbol of Kṛṣṇa\nbut Kṛṣṇa himself, sākṣāt\n\nMahāprabhuji always says \"mūrti\":\nmūrta-ākāra, Kṛṣṇa's concrete shape",
        edge=MAROON, lw=2.0)
    footer(ax, "Like udāttīkaraṇa, rāṣṭrīyakaraṇa or daivīkaraṇa, the speaker coins \"Kṛṣṇīkaraṇa\":\n"
               "giving matter Kṛṣṇa's form; bhajan then makes it Bhagavān", y=1, h=10)
    save(fig, "fig2_krishnikarana.png")


def fig3():
    fig, ax = canvas(4.9)
    title(ax, "Rati flows from within outward")
    cx, cy = 24, 50
    for r, fc, lab, ly in [(22, SAND, "the house", 68), (16.5, PALE, "the body", 62.5),
                           (11, SAND, "the ātmā", 57), (5.5, MAROON, "", 0)]:
        ax.add_patch(Circle((cx, cy), r, fc=fc, ec=TEAL if fc != MAROON else MAROON, lw=1.2))
        if lab:
            ax.text(cx, ly + (cy - 50), lab, ha="center", va="center", fontsize=7.0, color=TEAL)
    ax.text(cx, cy, "Para-\nmātmā", ha="center", va="center", fontsize=6.6, color="white",
            weight="bold", linespacing=1.1)
    ax.text(cx, 23.5, "aham ātmātmanāṁ … preṣṭhaḥ\n(Bhāgavata 3.9.42)", ha="center", va="top",
            fontsize=6.6, color=INK, linespacing=1.3)
    arrow(ax, 47, 50, 53, 50)
    box(ax, 54, 64, 45, 25, "By svabhāva: everywhere",
        "goonda-ism, a liquor bottle, the \"chair\",\nwealth, family, pāpa and puṇya;\n"
        "āstika and nāstika, Kṛṣṇa-bhakta and\nAllāh-bhakta: all are bhaktas of something", edge=GREY, hcolor=GREY)
    box(ax, 54, 35, 45, 25, "By saṅkalpa: Bhagavān alone",
        "sevā waters and fertilises the seed;\nātmarati stops going to other objects\n"
        "and turns only toward Bhagavān", edge=MAROON, lw=2.0)
    box(ax, 54, 13, 45, 18, "Anugraha",
        "does not produce bhakti: it lets the\nbhakti within come out, as water and\nmanure let what is in the seed sprout",
        edge=TEAL, bs=6.6)
    footer(ax, "Bīja-bhāve dṛḍhe tu syāt (Bhaktivardhinī 1): the seed-feeling is puṣṭi, anugraha, kṛpā;\n"
               "the efforts to make it grow are saṅkalpa, not svabhāva", y=0, h=10)
    save(fig, "fig3_seed_of_rati.png")


def fig4():
    fig, ax = canvas(4.6)
    title(ax, "The five aspects of the sevya (after the speaker's chart)")
    box(ax, 40, 79, 20, 9, "", "", edge=MAROON, lw=1.8)
    ax.text(50, 83.5, "Sevya", ha="center", va="center", fontsize=9.5, weight="bold", color=MAROON)
    ax.plot([10, 90], [72, 72], color=TEAL, lw=1.2)
    ax.plot([50, 50], [72, 79], color=TEAL, lw=1.2)
    items = [("Brahman", "māhātmya-\njñāna"), ("Paramātmā", "nirupādhika\nsneha"),
             ("Bhagavān", "bhakti"), ("Kṛṣṇa", "nirodha"), ("Kṛṣṇamūrti", "sevana")]
    for i, (a, b) in enumerate(items):
        x = 10 + i * 20
        ax.plot([x, x], [68, 72], color=TEAL, lw=1.2)
        edge = MAROON if i == 4 else TEAL
        box(ax, x - 9, 57, 18, 11, "", "", edge=edge, lw=2.0 if i == 4 else 1.3)
        ax.text(x, 62.5, a, ha="center", va="center", fontsize=8.0, weight="bold", color=edge)
        arrow(ax, x, 56.5, x, 50.5, color=OCHRE)
        box(ax, x - 9, 38, 18, 12, "", "", edge=GREY, fill=PALE, lw=1.0)
        ax.text(x, 44, b, ha="center", va="center", fontsize=7.0, color=INK, linespacing=1.2)
    arrow(ax, 92, 30, 8, 30, color=MAROON, lw=2.0)
    ax.text(50, 33.2, "order of availability: the mūrti is with us first; awareness of the rest grows gradually",
            ha="center", va="center", fontsize=6.8, color=MAROON)
    box(ax, 4, 13, 92, 13, "", "", edge=TEAL, fill=SAND, lw=1.0)
    ax.text(50, 19.5, "Mahāprabhuji does not state this by vidhāna; it is dyotita, suggested in the verses:\n"
                      "kṛṣṇa-sevā sadā kāryā (1) · paraṁ brahma tu kṛṣṇo hi (3) · tad evaitat prakāreṇa bhavati (5)",
            ha="center", va="center", fontsize=6.8, color=INK, linespacing=1.4)
    footer(ax, "As the awareness grows, sevā becomes \"five-fold strong\"", y=1, h=8)
    save(fig, "fig4_five_aspects.png")


def fig5():
    fig, ax = canvas(4.8)
    title(ax, "Brahman known like the Gaṅgā (Siddhāntamuktāvalī 5–9)")
    ax.text(25, 88, "The Gaṅgā", ha="center", va="center", fontsize=9, weight="bold", color=TEAL)
    ax.text(75, 88, "Brahman", ha="center", va="center", fontsize=9, weight="bold", color=MAROON)
    rows = [("water: what everyone sees", "everything: the world (sarvam)", GREY),
            ("the tīrtha with its māhātmya: gives\nbhukti and mukti to those who serve\nby the maryādā rule",
             "the Akṣara, the bṛhat:\nknown with its māhātmya", TEAL),
            ("the goddess: seen only through\nbhakti, by one who knows her as\nnot different from the stream",
             "Kṛṣṇa: Bhagavān appears\nonly to bhakti", MAROON)]
    for i, (a, b, c) in enumerate(rows):
        y = 64 - i * 23
        box(ax, 3, y, 44, 19, "", "", edge=c, lw=2.0 if c == MAROON else 1.3)
        ax.text(25, y + 9.5, a, ha="center", va="center", fontsize=7.0, color=INK, linespacing=1.3)
        box(ax, 53, y, 44, 19, "", "", edge=c, lw=2.0 if c == MAROON else 1.3)
        ax.text(75, y + 9.5, b, ha="center", va="center", fontsize=7.0, color=INK, linespacing=1.3)
        arrow(ax, 47.5, y + 9.5, 52.5, y + 9.5)
    footer(ax, "A fulfilled vow shows only māhātmya; for Bhagavān to become manifest there must be\n"
               "avyabhicāriṇī bhakti, which sevā brings out (tatsiddhyai tanuvittajā)", y=1, h=10)
    save(fig, "fig5_ganga.png")


def fig6():
    fig, ax = canvas(4.7 * 0.8, ymin=20)
    title(ax, "Brahmavāda to Kṛṣṇa, not Kṛṣṇavāda to Brahman")
    box(ax, 2, 40, 46, 48, "Śaṅkara's view",
        "Kṛṣṇavāda is used to set the\nbuddhi on Brahman\n\n"
        "like trāṭaka: stare at a dot\nuntil the practice is accomplished\n\n"
        "like a taxi: at the destination\nyou pay, and the taxi and you part", edge=TEAL)
    box(ax, 52, 40, 46, 48, "Mahāprabhuji (verse 12)",
        "atas tu brahmavādena kṛṣṇe\nbuddhir vidhīyatām\n\n"
        "\"everything is Brahman\" is applied\nto Kṛṣṇa-bhakti, not the reverse\n\n"
        "Kṛṣṇa is made our own limb\n(aṅgīkāra): like the feet we arrived\non, he is not cut off and left behind",
        edge=MAROON, lw=2.0)
    footer(ax, "By svabhāva Kṛṣṇa has made aṅgīkāra of us, as the earth holds us;\n"
               "by saṅkalpa we walk on it with firm feet so as not to slip", y=22, h=12)
    save(fig, "fig6_brahmavada_krishna.png")


def fig7():
    fig, ax = canvas(4.8 * 0.93, ymin=7)
    title(ax, "Sprouted from Brahman, not put on from outside")
    box(ax, 2, 56, 46, 32, "Not like this",
        "a pot-form placed on clay by effort\n"
        "a battery put into a mobile\n"
        "a cap of cetanā put on the jīva\n\n"
        "(Śaṅkara: sattā, caitanya, priyatā are\nBrahman's; nāma and rūpa are māyā)",
        edge=GREY, hcolor=GREY)
    box(ax, 52, 56, 46, 32, "But like this",
        "a flower: the potentiality in the tree\ncomes out (āvirbhāva)\n\n"
        "nāma, rūpa and karma come out of\nBrahman's sat, cit and ānanda;\n"
        "they too are dharmas of Brahman", edge=MAROON, lw=2.0)
    cols = [("Jaḍa", "sat manifest\ncit, ānanda covered", TEAL),
            ("Jīva", "sat, cit manifest\nānanda hidden", TEAL),
            ("Paramātmā", "sat, cit, ānanda\nall manifest", MAROON)]
    for i, (h, b, c) in enumerate(cols):
        x = 4 + i * 32
        box(ax, x, 26, 28, 22, h, b, edge=c, lw=2.0 if c == MAROON else 1.3, gap=5)
    footer(ax, "From our angle: Brahman's saccidānanda in jaḍa, jīva and īśvara.\n"
               "From Brahman's angle: jaḍa, jīva and īśvara manifest out of saccidānanda", y=8, h=12)
    save(fig, "fig7_sprouted_not_imposed.png")


def fig8():
    import math
    fig, ax = canvas(5.2)
    k = 6.2 / 5.2  # y units per x unit for a true circle
    title(ax, "The Akṣara in two forms (after the speaker's chart)")
    cx, cy, r = 32, 48, 27
    ax.add_patch(Ellipse((cx, cy), 2 * r, 2 * r * k, fc=SAND, ec=MAROON, lw=2.0))
    ax.add_patch(Ellipse((cx, cy + 0.68 * r * k), 22, 9, fc=PALE, ec=MAROON, lw=1.6))
    ax.text(cx, cy + 0.68 * r * k, "Puruṣottama", ha="center", va="center", fontsize=8, weight="bold", color=MAROON)
    ax.text(cx, cy + 0.22 * r * k, "Akṣara Brahman", ha="center", va="center", fontsize=8.4, weight="bold", color=TEAL)
    segs = [("puruṣa", ""), ("prakṛti", ""), ("svabhāva", "Viṣṇu"), ("karma", "Brahmā"), ("kāla", "Śiva")]
    ox, oy = cx, cy + 2
    rr = r * 0.97
    for i, (lab, god) in enumerate(segs):
        a2 = -10 - i * 32
        a1 = a2 - 32
        pts = [(ox, oy)] + [(ox + rr * math.cos(math.radians(a)), oy + rr * k * math.sin(math.radians(a)))
                            for a in [a1 + j * (a2 - a1) / 20 for j in range(21)]]
        ax.add_patch(plt.Polygon(pts, closed=True, fc=PALE, ec=TEAL, lw=1.0))
        mid = math.radians((a1 + a2) / 2)
        tx, ty = ox + math.cos(mid) * rr * 0.68, oy + math.sin(mid) * rr * k * 0.68
        ax.text(tx, ty, lab + ("\n(" + god + ")" if god else ""), ha="center", va="center",
                fontsize=6.3, color=INK, linespacing=1.1)
    ax.text(cx, 5, "sarvarūpa: kāla, karma, svabhāva, prakṛti, puruṣa", ha="center", va="center",
            fontsize=6.6, color=TEAL)
    box(ax, 67, 54, 32, 34, "ekaṁ tasmād\nvilakṣaṇam",
        "beyond kāla … puruṣa;\nthe dhāma of the\nPuruṣottama; manifestly\nsaccidānanda:\nagaṇitānanda",
        edge=MAROON, lw=2.0, hs=8.0, gap=8.5)
    box(ax, 67, 13, 32, 36, "sarvaṁ syāt",
        "becomes everything;\nānanda withdrawn:\ngaṇitānanda\n\nprākṛtāḥ sakalā devā\ngaṇitānandakaṁ bṛhat\n(Kṛṣṇāśraya 8)",
        edge=TEAL, hs=8.0, bs=6.5)
    ax.text(83, 5, "Puruṣottama and Akṣara are joined\nwithout a break (avicchinnatayā)", ha="center",
            va="center", fontsize=6.3, color=GREY, linespacing=1.3)
    save(fig, "fig8_akshara_two_forms.png")


if __name__ == "__main__":
    for f in (fig1, fig2, fig3, fig4, fig5, fig6, fig7, fig8):
        f()
