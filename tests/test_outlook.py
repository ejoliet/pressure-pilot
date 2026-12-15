"""Pressure-only outlook boundary cases."""

import unittest

from standalone.outlook import condition, outlook
from test_model import station


class OutlookChecks(unittest.TestCase):
    def test_provisional(self):
        rows = {i: {"p": 1010 - i * 2} for i in range(4)}
        w = outlook(rows, 3, None)
        self.assertTrue(w["fallback"])
        self.assertEqual(w["changes"], [-3, None, None])
        self.assertEqual(w["conditions"][0], "Unsettled weather possible")
        del rows[2]
        self.assertEqual(outlook(rows, 3, None)["changes"], [None] * 3)

    def test_boundaries(self):
        self.assertEqual(condition(1.5, 3), "Clearing possible")
        self.assertEqual(condition(1.5, 12), "Little change expected")
        self.assertEqual(condition(-2, 6), "Unsettled weather possible")

    def test_no_lookahead(self):
        self.assertEqual(outlook(station(920), 300, 1), outlook(station(301), 300, 1))

    def test_daily_signal(self):
        w = outlook(station(1441), 1440, 0)
        self.assertEqual(w["changes"], [0, 2, 0])
