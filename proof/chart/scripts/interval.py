"""Compute the studio tick interval for a horizontal linear axis from zero."""

from argparse import ArgumentParser
from fractions import Fraction


def interval(span, width, label):
    slots = max(2, width // (label + 12))
    ideal = Fraction(span, slots)
    power = 0
    while ideal < 1:
        ideal *= 10
        power -= 1
    while ideal >= 10:
        ideal /= 10
        power += 1

    for lower, upper in ((1, 2), (2, 5), (5, 10)):
        if ideal < upper:
            step = lower if ideal * ideal < lower * upper else upper
            if step == 10:
                step, power = 1, power + 1
            if power < 0:
                return "0." + "0" * (-power - 1) + str(step)
            return str(step) + "0" * power


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("span", type=Fraction)
    parser.add_argument("axis_pixels", type=Fraction)
    parser.add_argument("widest_label_pixels", type=Fraction)
    args = parser.parse_args()
    if args.span <= 0 or args.axis_pixels <= 0 or args.widest_label_pixels < 0:
        parser.error("Provide a positive span and axis length, and a nonnegative label width.")
    print(interval(args.span, args.axis_pixels, args.widest_label_pixels))
