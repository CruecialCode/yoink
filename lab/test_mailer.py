"""A registration check suggested by the disagreement on Tide Lamp (y5).

Use a mark at the same finished, front-view position in each original. If
instead the drawings are already compensated for motion, see the other test.
The original prompt, answer key and reviews stay unchanged.
"""
import unittest

# All measurements in micrometres. Coordinates increase to the viewer's right.
WIDTH = 108_000
SLITS = range(6_000, 100_801, 1_200)
TRAVEL = (0, 300, 600, 900)
MARK = SLITS[10]  # A 0.20 mm vertical stroke centered at 18 mm.


def press_file(compensate, already_offset=False):
    """Print four interlaced drawings, seen here from the ink side."""
    art = {}
    for drawing, travel in zip("CADB", TRAVEL):
        mark = MARK - travel if already_offset else MARK
        for slit in SLITS:
            home = slit - travel
            for x in range(home - 150, home + 150):
                # The drawing is sampled at the requested point in the original.
                sample = x + travel if compensate else x
                art[WIDTH - x] = (drawing, -100 <= sample - mark < 100)
    return art


def assemble(art):
    """Slide the carrier and read the fixed screen, one slit at a time."""
    frames = []
    for travel in TRAVEL:
        visible = []
        for slit in SLITS:
            for x in range(slit - 90, slit + 90):
                visible.append(art[WIDTH - (x - travel)])
        frames.append(visible)
    return frames


def visible_ink(frames):
    return [sum(ink for _, ink in frame) for frame in frames]


class TideLamp(unittest.TestCase):
    def test_same_sequence_different_picture(self):
        fixed = assemble(press_file(False))
        offset = assemble(press_file(True))
        for frames in (fixed, offset):
            for frame, expected in zip(frames, "CADB"):
                self.assertEqual({name for name, _ in frame}, {expected})
        # Both show the right drawing. Only one keeps the mark in view.
        self.assertEqual(visible_ink(fixed), [180, 0, 0, 0])
        self.assertEqual(visible_ink(offset), [180] * 4)

    def test_different_input_reverses_the_call(self):
        self.assertEqual(visible_ink(assemble(press_file(False, already_offset=True))), [180] * 4)
        self.assertEqual(visible_ink(assemble(press_file(True, already_offset=True))), [180, 0, 0, 0])

    def test_proof_b(self):
        # At 1.201 mm pitch, each period contributes one micrometre of drift.
        leaks = [max(0, SLITS[0] + 1_201 * i - 150 - (center - 90))
                 for i, center in enumerate(SLITS)]
        self.assertEqual(next(i for i, leak in enumerate(leaks, 1) if leak), 62)
        self.assertEqual(leaks[-1], 19)


if __name__ == "__main__":
    unittest.main()
