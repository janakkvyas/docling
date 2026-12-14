#!/usr/bin/env python3
"""Figures 5-8 for Siddhantamuktavali Lecture 2, Part 2 (2026-10-08)."""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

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


def box(ax, x, y, w, h, head, body, edge=TEAL, fill=SAND, hsize=8.5, bsize=6.8, lw=1.2,
        hgap=2.0, bgap=7.0):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.012", fc=fill, ec=edge, lw=lw))
    if head:
        ax.text(x + w / 2, y + h - hgap, head, ha="center", va="top", fontsize=hsize,
                fontweight="bold", color=edge)
    if body:
        ax.text(x + 1.8, y + h - (bgap if head else 2.2), body, ha="left", va="top",
                fontsize=bsize, color=INK, linespacing=1.35)


def arrow(ax, p, q, color=OCHRE, lw=1.4, rad=0.0):
    ax.add_patch(FancyArrowPatch(p, q, arrowstyle="-|>", mutation_scale=11, color=color, lw=lw,
                                 connectionstyle=f"arc3,rad={rad}"))


def title(ax, text, sub=None):
    ax.text(50, 99, text, ha="center", va="top", fontsize=12, fontweight="bold", color=INK)
    if sub:
        ax.text(50, 94.8, sub, ha="center", va="top", fontsize=7.4, color=GREY, style="italic")


def banner(ax, y, h, text, fc=OCHRE, size=7.2):
    ax.add_patch(FancyBboxPatch((3, y), 94, h, boxstyle="round,pad=0.012", fc=fc, ec=fc))
    ax.text(50, y + h / 2, text, ha="center", va="center", fontsize=size, color="white",
            fontweight="bold", linespacing=1.35)


def save(fig, name):
    fig.savefig(OUT / name, dpi=200, bbox_inches="tight", pad_inches=0.12,
                facecolor=fig.get_facecolor())
    plt.close(fig)


# Figure 5 ---------------------------------------------------------------
def fig5():
    fig, ax = canvas(7.0)
    title(ax, "Sadā and Kāryā: The Two Opening Verses",
          "kṛṣṇa-sevā sadā kāryā mānasī sā parā matā … (Siddhāntamuktāvalī 1–2)")
    box(ax, 3, 68, 29, 22, "KṚṢṆA = kṛṣ + ṇa",
        "kṛṣ: sat;  ṇa: ānanda\nsat + ānanda = Sadānanda\n\nKṛṣṇa-sevā is the dharmī;\nBhagavān's six qualities\nare its dharmas")
    box(ax, 35.5, 68, 29, 22, "SADĀ: always",
        "the sevā of Sadānanda goes on\nalways, in every form we serve\n(dog, spouse, client, business):\nŚuka's backhanded slap to\nParīkṣit is still going on")
    box(ax, 68, 68, 29, 22, "KĀRYĀ: to be done",
        "choose Kṛṣṇa as Kṛṣṇa, in his\nmūla, not sthūla, form, with\njñāna, icchā and prayatna:\nthe saṅkalpa in which you\nare free", edge=MAROON, lw=1.6)
    banner(ax, 61, 5, "sadā yet kāryā, kāryā yet sadā:  viruddha-dharmāśrayatā", fc=TEAL)

    w, y, h = 21.5, 36, 21
    cards = [
        ("sadā kāryā", "no limit of time: sleeping,\neating, business, children\nall become sevā:\nthe aiśvarya of sevā"),
        ("mānasī sā parā", "Bhagavān is camouflaged\nas the mind, lord of the\nsenses; in mānasī sevā\nhe becomes manifest\nin the mind"),
        ("cetas tat-pravaṇam", "citta = vāsudevātmaka,\nthe store of all the\n'property' of experience;\nsevā stored there lasts\nwhen body, wealth and\nmind fail"),
        ("tanu-vittajā", "the means: sevā born\nof one's own body and\none's own wealth"),
    ]
    for i, (h1, b1) in enumerate(cards):
        x = 3 + i * (w + 3)
        box(ax, x, y, w, h, h1, b1, bsize=6.2, hsize=7.6, bgap=6.0)
        arrow(ax, (x + w / 2, y), ((20, 38, 62, 80)[i], 24.5), lw=1.1)

    box(ax, 6, 8, 42, 16, "tataḥ saṁsāra-duḥkhasya nivṛttiḥ",
        "sorrow is not removed but no longer felt:\nanaesthesia during the operation\n= vairāgya", edge=MAROON, hsize=7.8, bsize=6.5)
    box(ax, 52, 8, 42, 16, "brahma-bodhanam",
        "Brahman known as ānanda, in oneself\nand in the prapañca; sorrow too a līlā\n= jñāna", edge=MAROON, hsize=7.8, bsize=6.5)
    ax.text(50, 3.2, "by-products, not purposes, of one absorbed in sevā (Gosāīṁjī's Vivṛti on verse 2)",
            ha="center", va="center", fontsize=6.6, color=GREY, style="italic")
    save(fig, "fig5_sada_karya.png")


# Figure 6 ---------------------------------------------------------------
def fig6():
    fig, ax = canvas(6.6)
    title(ax, "Svataḥ-puruṣārtha and Parataḥ-puruṣārtha",
          "puruṣeṇa arthyate iti puruṣārthaḥ: what the puruṣa of sixteen kalās seeks")
    chains = [
        ["food", "living", "this work,\nthat work", "?"],
        ["medicine", "illness\nremoved", "living", "?"],
        ["train", "station", "job, business,\na friend", "?"],
    ]
    ys = [79, 67, 55]
    for chain, y in zip(chains, ys):
        for j, item in enumerate(chain[:-1]):
            x = 3 + j * 17
            box(ax, x, y, 14, 8.5, None, None, edge=GREY)
            ax.text(x + 7, y + 4.25, item, ha="center", va="center", fontsize=6.7, color=INK,
                    linespacing=1.2)
            if j < len(chain) - 2:
                arrow(ax, (x + 14.3, y + 4.25), (x + 16.7, y + 4.25), lw=1.1)
    ax.text(28, 51.5, "each is parataḥ: it is for something further", ha="center", va="top",
            fontsize=6.6, color=GREY, style="italic")
    box(ax, 55, 55, 42, 32.5, "SVATAḤ: wanted for itself",
        "'Why do you want to be satisfied?'\n'We can't say any other purpose.'\n\nSatisfaction satisfies; in our words,\nānanda is svataḥ-puruṣārtha: for it we\nseek happiness and bear sorrow.\nAt some stage one must admit:\nthis has no fruit; it simply is.",
        edge=MAROON, lw=1.6, bsize=6.6)
    for y in ys:
        arrow(ax, (51.4, y + 4.25), (54.6, 71), lw=1.0, rad=0.0)

    box(ax, 3, 14, 45, 29, "Sevā as a limb (anya-śeṣatva)",
        "sevā for dharma, for earning artha,\nfor satisfying wants, for mukti;\nsevā with some purpose kept for it\n\n'not Kṛṣṇa-sevā: be absolutely\nclear in your mind'\n\ntoday in the havelīs everything but\nsevā is the svataḥ-puruṣārtha",
        bsize=6.5)
    box(ax, 52, 14, 45, 29, "Sevā as svataḥ-puruṣārtha",
        "phalātmaka-nāmoktyā: the name Kṛṣṇa\nis itself the fruit (Gosāīṁjī's Vivṛti)\n\ndharma is for sevā; artha is earned\nfor sevā; wants are satisfied by sevā;\ndharma, artha, kāma, mokṣa all become\npuruṣārthas of sevā\n\nthe fruit of sevā is sevā",
        edge=MAROON, lw=1.6, bsize=6.5)
    banner(ax, 3, 7, "Gosāīṁjī's benchmark:  svataḥ-puruṣārthatvena sevākṛtiḥ svasiddhāntaḥ, na tv anya-śeṣatvena")
    save(fig, "fig6_svatah_purushartha.png")


# Figure 7 ---------------------------------------------------------------
def fig7():
    fig, ax = canvas(6.6)
    title(ax, "From Kriyā to Līlā: The Speaker's Chart",
          "each step keeps the same action and adds what moves it; sevā must climb to the top")
    steps = [
        ("kriyā", "svabhāva", "the storm blows you away, the flood carries you off,\nyou roll down a slope: no saṅkalpa"),
        ("karma", "saṅkalpa", "jñāna, icchā, prayatna join in: skating, the bungee\njump; done with oneself; responsibility comes"),
        ("vyavahāra", "prabhāva", "done towards another, 'behaviour': rolling someone\nalong with you; abuse given without thought of him"),
        ("nīti", "samavedanā", "fellow-feeling: 'if someone abused me, how would\nI feel?'"),
        ("dharma", "saṁbodha", "distinctive, not instinctive, knowledge of the norm:\nthe suicide who would kill another may pass nīti, not dharma"),
        ("abhinaya", "ānanda-pradānārtha", "to give ānanda to another, leading him to it:\nnayana, netā, abhinetā"),
        ("līlā", "ānanda-rūpa", "the expression of one's own ānanda: singing in the\nbathroom, no prize; the gopīs who knew neither self nor world"),
    ]
    rh, gap, y0 = 9.2, 1.6, 12.5
    for i, (name, src, ex) in enumerate(steps):
        y = y0 + i * (rh + gap)
        x = 3 + i * 2.6
        top = i == len(steps) - 1
        edge = MAROON if top else TEAL
        ax.add_patch(FancyBboxPatch((x, y), 97 - x, rh, boxstyle="round,pad=0.012",
                                    fc=SAND, ec=edge, lw=1.6 if top else 1.1))
        ax.text(x + 1.5, y + rh / 2 + 1.4, name, ha="left", va="center", fontsize=8.6,
                fontweight="bold", color=edge)
        ax.text(x + 1.5, y + rh / 2 - 2.0, "by " + src, ha="left", va="center", fontsize=6.4,
                color=OCHRE, style="italic")
        ax.text(x + 24, y + rh - 1.6, ex, ha="left", va="top", fontsize=6.4, color=INK,
                linespacing=1.3)
        if i < len(steps) - 1:
            arrow(ax, (x + 6, y + rh + 0.1), (x + 8.6, y + rh + gap - 0.1), lw=1.0)
    banner(ax, 0.5, 10.5,
           "Sevā may begin as kriyā, 'but it must reach the goal of līlā': Bhagavān is beyond vyavahāra,\n"
           "above dharma, and sees from within through any abhinaya. Mānasī sevā is not done,\n"
           "like dhyāna; it happens, like the whistle of a pressure cooker.",
           size=6.6)
    save(fig, "fig7_kriya_to_lila.png")


# Figure 8 ---------------------------------------------------------------
def fig8():
    fig, ax = canvas(6.9)
    title(ax, "Tanu-vittajā Is a Dvandva",
          "tat-siddhyai tanu-vittajā (Siddhāntamuktāvalī 2): body and wealth weigh equally")
    rows = [
        ("dvigu", "number + name", "the qualified leads", "two cows; bicycle, tricycle"),
        ("karmadhāraya", "adjective + noun", "the qualified leads", "nīla-kamala, pītāmbara, nīlāmbara"),
        ("tatpuruṣa", "main + secondary", "the later member leads", "Rāmātmaja, Rāma-bhāryā, rāja-putra"),
        ("dvandva", "two main names", "both members lead", "Rādhā-Kṛṣṇa, Sītā-Rāma, Pārvatī-Parameśvara"),
        ("avyayībhāva", "prefix + name", "the first member leads", "nirmakṣikam; the mosquito oil 'Nirmaśaka'"),
        ("bahuvrīhi", "for something else", "another thing leads", "'Black Cap', the man who wears one"),
    ]
    cols = [3, 19, 36, 56]
    heads = ["samāsa", "made of", "which member leads", "the speaker's example"]
    yh = 86
    for c, hd in zip(cols, heads):
        ax.text(c + 1, yh, hd, ha="left", va="center", fontsize=7.2, fontweight="bold", color=TEAL)
    rh = 5.2
    for i, row in enumerate(rows):
        y = yh - 1.5 - (i + 1) * rh
        dv = row[0] == "dvandva"
        ax.add_patch(FancyBboxPatch((3, y), 94, rh - 0.8, boxstyle="round,pad=0.012",
                                    fc=SAND if not dv else PALE, ec=MAROON if dv else GREY,
                                    lw=1.6 if dv else 0.6))
        for c, cell in zip(cols, row):
            ax.text(c + 1, y + (rh - 0.8) / 2, cell, ha="left", va="center",
                    fontsize=6.6 if c else 7.0, color=MAROON if (dv and c == 3) else INK,
                    fontweight="bold" if c == 3 else "normal")
    w, y, h = 29.3, 15, 30
    box(ax, 3, y, w, h, "money given",
        "sevā got done by another\nfor wealth (vittaṁ dattvā\nanyena puruṣeṇa kṛtvā kāritā)\n\nthe body is not one's own:\ngrows into ahaṅkāra,\n'the sevā runs on my money';\nthe rich man who paid\nand slept", bsize=6.3)
    box(ax, 35.4, y, w, h, "money taken",
        "sevā done for someone by\none who takes money\n(etādṛśena puṁsā kṛtā)\n\nthe wealth is not one's own:\ngrows into dainya, holding\nout a hand to the payer;\nthe bālakas' scooter, kicked\nand filled with petrol, is no\ntanu-vittajā either", bsize=6.3)
    box(ax, 67.7, y, w, h, "both one's own",
        "nivedana of all that is one's\nown for Bhagavān, and one's\nown body applied to sevā\n\nprema arises; sevā enters\nthe citta: mānasī sevā;\nby-products: vairāgya\n(no sorrow felt) and jñāna\n(Akṣara Brahman in all)", edge=MAROON, lw=1.6, bsize=6.3)
    ax.text(50, 49.0, "etādṛśyau te tat-sādhike na: these two do not accomplish it (Gosāīṁjī's Vivṛti on verse 2)",
            ha="center", va="center", fontsize=6.6, color=GREY, style="italic")
    banner(ax, 2, 9,
           "Of the six dharmas of sevā: aiśvarya is shown in sadā, vairāgya in the cessation of sorrow,\n"
           "jñāna in brahma-bodhana.  Vīrya, yaśas and śrī: homework for the next session.", size=6.8)
    save(fig, "fig8_tanu_vittaja.png")


if __name__ == "__main__":
    fig5()
    fig6()
    fig7()
    fig8()
